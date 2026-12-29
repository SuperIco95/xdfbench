"""XDF parsing, safe MATH evaluation, raw <-> value codec."""
import ast, bisect, math, operator as op, struct
import xml.etree.ElementTree as ET

OPS={ast.Add:op.add,ast.Sub:op.sub,ast.Mult:op.mul,ast.Div:op.truediv,ast.Mod:op.mod,
     ast.USub:op.neg,ast.UAdd:op.pos,ast.BitAnd:lambda a,b:int(a)&int(b),ast.BitOr:lambda a,b:int(a)|int(b)}
FUNCS={"abs":abs,"sqrt":math.sqrt,"exp":math.exp,"log":math.log,"min":min,"max":max}

def compile_math(expr):
    """Whitelisted AST only; no eval(). '^' means power."""
    tree=ast.parse(expr.strip().replace("^","**"),mode="eval").body
    def run(n,x):
        if isinstance(n,ast.Constant) and type(n.value) in(int,float): return n.value
        if isinstance(n,ast.Name) and n.id in("X","x"): return x
        if isinstance(n,ast.UnaryOp): return OPS[type(n.op)](run(n.operand,x))
        if isinstance(n,ast.BinOp):
            a,b=run(n.left,x),run(n.right,x)
            if isinstance(n.op,ast.Pow):
                if abs(b)>16: raise ValueError("exponent too large")
                return float(a)**b
            return OPS[type(n.op)](a,b)
        if isinstance(n,ast.Call) and isinstance(n.func,ast.Name):
            return FUNCS[n.func.id.lower()](*[run(a,x) for a in n.args])
        raise ValueError("unsupported MATH: "+expr)
    return lambda x:run(tree,x)

def num(s,d=0):
    return int(s,0) if s not in(None,"") else d

class Axis:
    def __init__(s,node,defs,base):
        e=node.find("EMBEDDEDDATA"); m=node.find("MATH")
        s.expr=m.get("equation","X") if m is not None else "X"
        s.unit=node.findtext("units","")
        s.dp=min(max(num(node.findtext("decimalpl"),2),0),6)
        s.labels=[l.get("value") for l in node.findall("LABEL")]
        info=node.find("embedinfo")
        s.link=info.get("linkobjid") if info is not None else None
        s.addr=None; s.why=""; s._inv=None; s.flt=False
        if e is None or e.get("mmedaddress") is None: return
        f=num(e.get("mmedtypeflags"),defs["flags"])
        s.addr=base(num(e.get("mmedaddress")))
        s.bits=num(e.get("mmedelementsizebits"),defs["bits"])
        s.rows=num(e.get("mmedrowcount"),1) or 1
        s.cols=num(e.get("mmedcolcount"),1) or 1
        s.signed=bool(f&1); s.little=bool(f&2); s.colmajor=bool(f&4)
        if s.bits not in(8,16,24,32): s.why="element size"
        if f&0x10000: s.why="floating point"; s.flt=True
        maj=num(e.get("mmedmajorstridebits")); mnr=num(e.get("mmedminorstridebits"))
        if mnr not in(0,s.bits) or maj not in(0,s.bits*(s.rows if s.colmajor else s.cols)): s.why="custom stride"
        try: s.f=compile_math(s.expr)
        except Exception: s.why="unsupported MATH"

    def offset(s,r,c):
        i=c*s.rows+r if s.colmajor else r*s.cols+c
        a=s.addr+i*(s.bits//8)
        return a,a+s.bits//8

    def raw(s,buf,r,c):
        a,b=s.offset(r,c)
        if a<0 or b>len(buf): raise ValueError("address outside BIN")
        if s.flt: return struct.unpack(("<" if s.little else ">")+"f",buf[a:b])[0]
        return int.from_bytes(buf[a:b],"little" if s.little else "big",signed=s.signed)

    def value(s,buf,r,c):
        v=float(s.f(s.raw(buf,r,c)))
        if not math.isfinite(v): raise ValueError("non-finite value")
        return v

    def encode(s,v):
        """Inverse MATH: nearest representable raw (exhaustive, so any equation works)."""
        if s.why or s.bits>16: raise ValueError("read-only: "+(s.why or "over 16 bits"))
        if s._inv is None:
            lo=-(1<<s.bits-1) if s.signed else 0
            pairs=[]
            for x in range(lo,lo+(1<<s.bits)):
                try: y=float(s.f(x))
                except (ArithmeticError,ValueError): continue
                if math.isfinite(y): pairs.append((y,x))
            pairs.sort(); s._inv=([p[0] for p in pairs],[p[1] for p in pairs])
        ys,xs=s._inv
        if not math.isfinite(v) or not ys or ys[0]==ys[-1]: raise ValueError("cannot invert")
        tol=abs(v)*1e-9+1e-9
        if v<ys[0]-tol or v>ys[-1]+tol: raise ValueError(f"{v} outside range {ys[0]:g}..{ys[-1]:g}")
        i=bisect.bisect_left(ys,v)
        j=min((k for k in(i-1,i) if 0<=k<len(ys)),key=lambda k:abs(ys[k]-v))
        return xs[j].to_bytes(s.bits//8,"little" if s.little else "big",signed=s.signed)

def parse_categories(data):
    root=ET.fromstring(data)
    h=root.find("XDFHEADER")
    cats={num(c.get("index")):c.get("name","") for c in (h.findall("CATEGORY") if h is not None else []) if c.get("index") is not None and c.get("name")}
    return [cats[i] for i in sorted(cats)]

def parse(data):
    root=ET.fromstring(data)
    h=root.find("XDFHEADER")
    bo=h.find("BASEOFFSET") if h is not None else None
    if bo is not None: off,sub=num(bo.get("offset")),num(bo.get("subtract"))
    else: off,sub=num((h.findtext("BASEOFFSET") or h.findtext("baseoffset")) if h is not None else None),0
    base=lambda a:a-off if sub else a+off
    d=h.find("DEFAULTS") if h is not None else None
    defs={"bits":8,"flags":0}
    if d is not None:
        defs={"bits":num(d.get("datasizeinbits") or d.get("sizeinbits"),8),"flags":num(d.get("signed"))|num(d.get("lsbfirst"))<<1}
    cats={num(c.get("index")):c.get("name","") for c in (h.findall("CATEGORY") if h is not None else []) if c.get("index") is not None and c.get("name")}
    ptypes={"XDFTABLE":"Tables","XDFCONSTANT":"Scalars","XDFFLAG":"Flags"}
    tables={}
    for n,node in enumerate(root):
        if node.tag not in ptypes: continue
        axes={a.get("id"):a for a in node.findall("XDFAXIS")}
        znode=axes.get("z") if node.tag=="XDFTABLE" else node
        if znode is None: continue
        z=Axis(znode,defs,base)
        if z.addr is None: continue
        if node.tag=="XDFFLAG":
            mask=num(node.findtext("mask"),1); z.f=lambda x,m=mask:int(bool(x&m)); z.why="bit flag"
        elif znode.find(".//mask") is not None or znode.find("EMBEDDEDDATA").get("mmedmask"): z.why="bitmask"
        tid=node.get("uniqueid") or f"item{n}"
        if tid in tables: tid+=f"_{n}"
        mcats=[]
        for cm in node.findall("CATEGORYMEM"):
            cname=cats.get(num(cm.get("category"),-1)-1)
            if cname and cname not in mcats: mcats.append(cname)
        tables[tid]={"id":tid,"title":node.findtext("title",tid),"desc":node.findtext("description",""),
            "type":ptypes[node.tag],"cats":mcats,
            "z":z,"x":Axis(axes["x"],defs,base) if "x" in axes else None,
            "y":Axis(axes["y"],defs,base) if "y" in axes else None}
    return tables,root.find(".//XDFCHECKSUM") is not None
