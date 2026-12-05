# Tratamento de fotos de imóveis: remove a marca da Domus (LaMa), endireita e ajusta luz e cor.
# Uso: python tratar_fotos.py entrada.jpg saida.jpg   (veja README.md)
import sys, os, urllib.request
import numpy as np,cv2,torch,time
torch.set_num_threads(8)
M=torch.jit.load(os.environ.get('LAMA','big-lama.pt'),map_location='cpu').eval()
def lama(img, mask):
    h,w=img.shape[:2]; H=(h+7)//8*8; W=(w+7)//8*8
    im=np.pad(img,((0,H-h),(0,W-w),(0,0)),mode='reflect'); mk=np.pad(mask,((0,H-h),(0,W-w)))
    t=torch.from_numpy(cv2.cvtColor(im,cv2.COLOR_BGR2RGB)).permute(2,0,1)[None].float()/255
    m=torch.from_numpy((mk>0).astype(np.float32))[None,None]
    with torch.no_grad(): o=M(t,m)[0].permute(1,2,0).numpy()
    o=cv2.cvtColor(np.clip(o*255,0,255).astype(np.uint8),cv2.COLOR_RGB2BGR)[:h,:w]
    return o

MAPA = "https://ngvnlaxtstjqmsoillne.supabase.co/storage/v1/object/public/imoveis/tratadas/modelos/domus-alpha.jpg"
_b = np.frombuffer(urllib.request.urlopen(MAPA).read(), np.uint8)
A0 = cv2.imdecode(_b, cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255; AH, AW = A0.shape
def grad(x):
    x=x.astype(np.float32); return cv2.magnitude(cv2.Sobel(x,cv2.CV_32F,1,0),cv2.Sobel(x,cv2.CV_32F,0,1))
TG=grad(A0*255)
def onde_marca(img):
    h,w=img.shape[:2]; s=w/1440
    x=int(round((w-AW*s)/2)); y=int(round((h-AH*s)/2-8*s))
    t=cv2.resize(TG,None,fx=s,fy=s); g=grad(cv2.cvtColor(img,cv2.COLOR_BGR2GRAY))
    x0,y0=max(0,x-12),max(0,y-12); win=g[y0:y0+t.shape[0]+24,x0:x0+t.shape[1]+24]
    if win.shape[0]<t.shape[0] or win.shape[1]<t.shape[1]: return None
    r=cv2.matchTemplate(win,t,cv2.TM_CCOEFF_NORMED); _,mv,_,ml=cv2.minMaxLoc(r)
    return (mv,s,x0+ml[0],y0+ml[1])
def tirar_marca(img, limiar=0.08):
    d=onde_marca(img)
    if not d or d[0]<limiar: return img, 0.0
    sc,s,x,y=d
    a=cv2.resize(A0,None,fx=s,fy=s,interpolation=cv2.INTER_LINEAR)
    m=cv2.dilate((a>0.05).astype(np.uint8),np.ones((max(3,int(5*s)|1),)*2))
    P=int(90*s)+16; h,w=img.shape[:2]
    X0,Y0=max(0,x-P),max(0,y-P); X1,Y1=min(w,x+a.shape[1]+P),min(h,y+a.shape[0]+P)
    crop=img[Y0:Y1,X0:X1].copy(); mk=np.zeros(crop.shape[:2],np.uint8)
    mk[y-Y0:y-Y0+a.shape[0], x-X0:x-X0+a.shape[1]]=m[:min(a.shape[0],Y1-y),:min(a.shape[1],X1-x)]
    out=img.copy(); out[Y0:Y1,X0:X1]=lama(crop,mk); return out, sc
def realce(img):
    f=img.astype(np.float32)/255
    lab=cv2.cvtColor(f,cv2.COLOR_BGR2LAB); L,A,B=cv2.split(lab)   # L 0..100
    # balanço de branco: puxa a média dos meios-tons para o neutro (60%), sem zerar a cor de madeira/pedra
    mid=(L>25)&(L<85)
    if mid.sum()>1000:
        A-=0.6*np.clip(np.median(A[mid]),-6,6); B-=0.6*np.clip(np.median(B[mid]),-8,8)
    # exposição: leva a mediana de L para ~58 com gama, protegendo as altas luzes
    med=np.median(L)/100
    g=np.clip(np.log(0.58)/np.log(max(med,0.05)),0.7,1.3) if med<0.58 else 1.0
    Ln=np.power(np.clip(L/100,0,1),g)
    # níveis: corta 0,3% de cada ponta
    lo,hi=np.percentile(Ln,0.3),np.percentile(Ln,99.7)
    Ln=np.clip((Ln-lo)/max(hi-lo,0.3),0,1)
    # sombras e luzes (tipo Lightroom): CLAHE suave misturado
    c=cv2.createCLAHE(clipLimit=1.6,tileGridSize=(8,8)).apply((Ln*255).astype(np.uint8)).astype(np.float32)/255
    Ln=0.65*Ln+0.35*c
    # curva leve em S para dar profundidade, segurando o branco
    Ln=Ln+0.06*np.sin(np.pi*(Ln-0.5))*(1-Ln)
    L=(np.clip(Ln,0,1)*100).astype(np.float32)
    # vibrância: mais nas cores apagadas, menos nas já saturadas
    sat=np.sqrt(A**2+B**2); k=1+0.18*np.clip(1-sat/40,0,1)
    A*=k; B*=k
    out=cv2.cvtColor(cv2.merge([L,A,B]),cv2.COLOR_LAB2BGR)
    out=np.clip(out*255,0,255).astype(np.uint8)
    # nitidez de saída (unsharp leve)
    bl=cv2.GaussianBlur(out,(0,0),1.1); out=cv2.addWeighted(out,1.35,bl,-0.35,0)
    return out
def endireitar(img, maxg=2.5):
    g=cv2.cvtColor(img,cv2.COLOR_BGR2GRAY); h,w=g.shape
    lsd=cv2.createLineSegmentDetector(); ls=lsd.detect(cv2.resize(g,(w//2,h//2)))[0]
    if ls is None: return img
    ang=[];pes=[]
    for x1,y1,x2,y2 in ls.reshape(-1,4):
        L=np.hypot(x2-x1,y2-y1)
        if L<h/20: continue
        a=np.degrees(np.arctan2(x2-x1,y2-y1)); a=(a+90)%180-90
        if abs(a)<maxg: ang.append(a); pes.append(L)
    if len(ang)<6: return img
    a=float(np.average(ang,weights=pes))
    if abs(a)<0.3: return img
    M=cv2.getRotationMatrix2D((w/2,h/2),-a,1); r=cv2.warpAffine(img,M,(w,h),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
    # corta a borda girada
    t=np.radians(abs(a)); cw=int(w*np.cos(t)-h*np.sin(t)); ch=int(h*np.cos(t)-w*np.sin(t))
    cw=min(w,max(cw,int(w*0.9))); ch=min(h,max(ch,int(h*0.9)))
    x0=(w-cw)//2; y0=(h-ch)//2; r=r[y0:y0+ch,x0:x0+cw]
    return cv2.resize(r,(w,h),interpolation=cv2.INTER_CUBIC)
def tratar(img):
    img,sc=tirar_marca(img)
    img=endireitar(img)
    img=realce(img)
    h,w=img.shape[:2]; m=max(h,w)
    if m>1920: img=cv2.resize(img,None,fx=1920/m,fy=1920/m,interpolation=cv2.INTER_AREA)
    return img, sc

if __name__ == "__main__":
    img = cv2.imread(sys.argv[1]); res, sc = tratar(img)
    cv2.imwrite(sys.argv[2], res, [cv2.IMWRITE_JPEG_QUALITY, 88]); print("marca", round(sc, 2))
