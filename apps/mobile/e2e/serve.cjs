const http=require('http'),fs=require('fs'),path=require('path');const root=process.argv[2];
http.createServer((q,r)=>{let p=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!fs.existsSync(p)||fs.statSync(p).isDirectory())p=path.join(root,'index.html');
const ext=path.extname(p);r.writeHead(200,{'content-type':{'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.ttf':'font/ttf'}[ext]||'application/octet-stream'});fs.createReadStream(p).pipe(r);}).listen(Number(process.argv[3] || 8123));
