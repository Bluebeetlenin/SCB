// A small WebGL renderer for the 3D avatar: a few solid shapes, one soft light.
// No outside library, so it loads with the page and works under our CSP.

// -- MATRICES (column-major, like WebGL) ----------------------------------------
function m4Identity(){ return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
function m4Mul(a,b){
  const o=new Array(16);
  for(let c=0;c<4;c++) for(let r=0;r<4;r++)
    o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
  return o;
}
function m4Move(x,y,z){ return [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]; }
function m4Scale(x,y,z){ return [x,0,0,0, 0,y,0,0, 0,0,z,0, 0,0,0,1]; }
function m4Turn(axis,a){
  const c=Math.cos(a), s=Math.sin(a);
  if(axis==='x') return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1];
  if(axis==='y') return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1];
  return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1];
}
function m4Chain(...list){ return list.reduce(m4Mul, m4Identity()); }
function m4Perspective(fov,aspect,near,far){
  const f=1/Math.tan(fov/2), d=1/(near-far);
  return [f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*d,-1, 0,0,2*far*near*d,0];
}
// Keeps lighting right on stretched shapes.
function m3Normal(m){
  const a=m[0],b=m[1],c=m[2], d=m[4],e=m[5],f=m[6], g=m[8],h=m[9],i=m[10];
  const A=e*i-f*h, B=f*g-d*i, C=d*h-e*g;
  const det=a*A+b*B+c*C || 1;
  return [A/det,B/det,C/det, (c*h-b*i)/det,(a*i-c*g)/det,(b*g-a*h)/det, (b*f-c*e)/det,(c*d-a*f)/det,(a*e-b*d)/det];
}

// -- SHAPES ---------------------------------------------------------------------
// Every shape is a grid of points: f(u,v) gives a position and a normal.
function _grid(nu,nv,f){
  const pos=[], nor=[], idx=[];
  for(let j=0;j<=nv;j++) for(let i=0;i<=nu;i++){ const [p,n]=f(i/nu,j/nv); pos.push(...p); nor.push(...n); }
  for(let j=0;j<nv;j++) for(let i=0;i<nu;i++){
    const a=j*(nu+1)+i, b=a+nu+1;
    idx.push(a,b,a+1, a+1,b,b+1);
  }
  return {pos,nor,idx};
}
// A sphere, or the top part of one (to = how far down, 1 = whole ball).
function shapeSphere(to=1){
  return _grid(32, Math.max(8,Math.round(24*to)), (u,v)=>{
    const th=u*Math.PI*2, ph=v*to*Math.PI;
    const p=[Math.sin(ph)*Math.sin(th), Math.cos(ph), Math.sin(ph)*Math.cos(th)];
    return [p,p];
  });
}
// A pill shape along Y, centred: radius r, straight part len.
function shapeCapsule(r,len){
  return _grid(24, 24, (u,v)=>{
    const th=u*Math.PI*2, ph=v*Math.PI, top=v<=.5;
    const n=[Math.sin(ph)*Math.sin(th), Math.cos(ph), Math.sin(ph)*Math.cos(th)];
    return [[n[0]*r, n[1]*r+(top?len/2:-len/2), n[2]*r], n];
  });
}
// A cylinder or cone from radius top to radius bottom, with flat ends.
function shapeTube(top,bottom,h){
  const slope=(bottom-top)/h;
  return _grid(28, 6, (u,v)=>{
    const th=u*Math.PI*2, s=Math.sin(th), c=Math.cos(th);
    const rows=[[0,h/2,[0,1,0]],[top,h/2,[0,1,0]],[top,h/2,null],[bottom,-h/2,null],[bottom,-h/2,[0,-1,0]],[0,-h/2,[0,-1,0]]];
    const i=Math.min(5,Math.round(v*6));
    const [r,y,flat]=rows[i>2?Math.min(5,i-1):Math.min(2,i)];
    const l=Math.hypot(1,slope);
    return [[r*s,y,r*c], flat || [s/l, slope/l, c/l]];
  });
}
// A ring of radius 1 and thickness t, or part of one (arc in turns).
function shapeRing(t,arc=1){
  return _grid(40, 12, (u,v)=>{
    const a=u*arc*Math.PI*2, b=v*Math.PI*2;
    const n=[Math.cos(b)*Math.cos(a), Math.cos(b)*Math.sin(a), Math.sin(b)];
    return [[Math.cos(a)+n[0]*t, Math.sin(a)+n[1]*t, n[2]*t], n];
  });
}
function shapeBox(){
  const pos=[], nor=[], idx=[];
  [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].forEach((n,f)=>{
    const a=[n[1],n[2],n[0]], b=[n[1]*a[2]-n[2]*a[1], n[2]*a[0]-n[0]*a[2], n[0]*a[1]-n[1]*a[0]];
    [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(([s,t])=>{
      pos.push(...[0,1,2].map(k=>(n[k]+a[k]*s+b[k]*t)*.5)); nor.push(...n);
    });
    const o=f*4; idx.push(o,o+1,o+2, o,o+2,o+3);
  });
  return {pos,nor,idx};
}

// -- RENDERER -------------------------------------------------------------------
const _AV_VERT='attribute vec3 p;attribute vec3 n;uniform mat4 uVP,uM;uniform mat3 uN;varying vec3 vN,vW;'+
  'void main(){vec4 w=uM*vec4(p,1.0);vW=w.xyz;vN=uN*n;gl_Position=uVP*w;}';
const _AV_FRAG='precision mediump float;varying vec3 vN,vW;uniform vec3 uColor,uEye;uniform float uGloss;'+
  'void main(){vec3 n=normalize(vN);vec3 v=normalize(uEye-vW);if(dot(n,v)<0.0)n=-n;'+
  'vec3 l=normalize(vec3(0.45,0.7,0.65));float d=dot(n,l)*0.5+0.5;d=d*d;'+
  'float rim=pow(1.0-max(dot(n,v),0.0),3.0)*0.22;float s=pow(max(dot(n,normalize(l+v)),0.0),32.0)*uGloss;'+
  'gl_FragColor=vec4(uColor*(0.38+0.78*d)+vec3(rim+s),1.0);}';

function scbHexRgb(hex){ return [1,3,5].map(i=>parseInt(hex.substr(i,2),16)/255); }

// Returns null when the browser can't do WebGL.
function createAvatarRenderer(canvas){
  const gl=canvas.getContext('webgl',{antialias:true,preserveDrawingBuffer:true,alpha:false});
  if(!gl) return null;
  const sh=(type,src)=>{ const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s); return s; };
  const prog=gl.createProgram();
  gl.attachShader(prog,sh(gl.VERTEX_SHADER,_AV_VERT));
  gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,_AV_FRAG));
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const at={p:gl.getAttribLocation(prog,'p'), n:gl.getAttribLocation(prog,'n')};
  const un={}; ['uVP','uM','uN','uColor','uEye','uGloss'].forEach(k=>un[k]=gl.getUniformLocation(prog,k));
  const meshes={};
  const upload=(key,build)=>{
    if(meshes[key]) return meshes[key];
    const g=build();
    const buf=(target,data)=>{ const b=gl.createBuffer(); gl.bindBuffer(target,b); gl.bufferData(target,data,gl.STATIC_DRAW); return b; };
    return meshes[key]={
      p:buf(gl.ARRAY_BUFFER,new Float32Array(g.pos)), n:buf(gl.ARRAY_BUFFER,new Float32Array(g.nor)),
      i:buf(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(g.idx)), count:g.idx.length
    };
  };
  gl.enable(gl.DEPTH_TEST);
  return {
    // parts: [{key, build, m, color, gloss}]  view: {yaw, height, distance}
    draw(parts, view, bg){
      gl.viewport(0,0,canvas.width,canvas.height);
      const c=scbHexRgb(bg);
      gl.clearColor(c[0],c[1],c[2],1);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const vp=m4Chain(m4Perspective(.55, canvas.width/canvas.height, .1, 40), m4Move(0,-view.height,-view.distance), m4Turn('y',view.yaw));
      gl.uniformMatrix4fv(un.uVP,false,vp);
      // The camera's place in the world, for the highlights.
      gl.uniform3f(un.uEye, -Math.sin(view.yaw)*view.distance, view.height, Math.cos(view.yaw)*view.distance);
      parts.forEach(part=>{
        const mesh=upload(part.key,part.build);
        gl.bindBuffer(gl.ARRAY_BUFFER,mesh.p); gl.enableVertexAttribArray(at.p); gl.vertexAttribPointer(at.p,3,gl.FLOAT,false,0,0);
        gl.bindBuffer(gl.ARRAY_BUFFER,mesh.n); gl.enableVertexAttribArray(at.n); gl.vertexAttribPointer(at.n,3,gl.FLOAT,false,0,0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.i);
        gl.uniformMatrix4fv(un.uM,false,part.m);
        gl.uniformMatrix3fv(un.uN,false,m3Normal(part.m));
        gl.uniform3fv(un.uColor,scbHexRgb(part.color));
        gl.uniform1f(un.uGloss,part.gloss||.05);
        gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
      });
    },
    lose(){ const x=gl.getExtension('WEBGL_lose_context'); if(x) x.loseContext(); }
  };
}
