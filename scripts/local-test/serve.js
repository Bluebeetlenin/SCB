// Serves the repo from disk inside Playwright; blocks every external host.
const fs=require('fs'),path=require('path');
const ROOT=process.env.SCB_ROOT?path.resolve(process.env.SCB_ROOT):path.resolve(__dirname,'../..'), ORIGIN='http://localhost:8765';
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.mp4':'video/mp4','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png'};
exports.ORIGIN=ORIGIN;
exports.install=async(page,stubs={})=>{
  await page.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin===ORIGIN){
      const f=path.join(ROOT,decodeURIComponent(u.pathname==='/'?'/SoCloudyBro.html':u.pathname));
      if(f.startsWith(ROOT)&&fs.existsSync(f)&&fs.statSync(f).isFile())
        return r.fulfill({status:200,contentType:MIME[path.extname(f)]||'application/octet-stream',body:path.extname(f)==='.html'?fs.readFileSync(f,'utf8').replace(/\sintegrity="[^"]*"/g,''):fs.readFileSync(f)});
      return r.fulfill({status:404,body:'nf'});
    }
    for(const [re,body] of Object.entries(stubs)) if(new RegExp(re).test(u.href)) return r.fulfill({status:200,contentType:'text/javascript',body});
    return r.abort();
  });
};
