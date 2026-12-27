import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';

// Decode actual Playwright screenshot RGB(A) pixels. Bounding DOM alone is
// insufficient: an overlay can be behind a topmost popup (the prior defect).
export function exactRedFrame(png,rect,clip){
  assert.ok(png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'PNG signature');
  const w=png.readUInt32BE(16),h=png.readUInt32BE(20),depth=png[24],type=png[25],channels=type===2?3:type===6?4:0;
  assert.ok(w>0&&h>0&&w<=1500&&h<=1000&&depth===8&&channels&&png[28]===0,'supported bounded non-interlaced actual screenshot');
  const chunks=[];for(let off=8;off+12<=png.length;){const n=png.readUInt32BE(off),kind=png.toString('ascii',off+4,off+8);assert.ok(off+n+12<=png.length);if(kind==='IDAT')chunks.push(png.subarray(off+8,off+8+n));off+=n+12;if(kind==='IEND')break;}
  const stride=w*channels,raw=inflateSync(Buffer.concat(chunks),{maxOutputLength:h*(stride+1)});assert.equal(raw.length,h*(stride+1));const pixels=Buffer.alloc(w*h*channels);
  const paeth=(a,b,c)=>{const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);return da<=db&&da<=dc?a:db<=dc?b:c;};
  for(let y=0,i=0;y<h;y++){const filter=raw[i++];assert.ok(filter<=4);for(let x=0;x<stride;x++,i++){const j=y*stride+x,a=x>=channels?pixels[j-channels]:0,b=y?pixels[j-stride]:0,c=y&&x>=channels?pixels[j-stride-channels]:0;pixels[j]=(raw[i]+(filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):filter===4?paeth(a,b,c):0))&255;}}
  const redNear=(qx,qy)=>{for(let yy=Math.max(0,Math.floor(qy)-3);yy<=Math.min(h-1,Math.floor(qy)+3);yy++)for(let xx=Math.max(0,Math.floor(qx)-3);xx<=Math.min(w-1,Math.floor(qx)+3);xx++){const i=(yy*w+xx)*channels;if(pixels[i]===212&&pixels[i+1]===0&&pixels[i+2]===0&&(channels===3||pixels[i+3]===255))return true;}return false;};
  const x=rect.x-clip.x,y=rect.y-clip.y,rw=rect.width,rh=rect.height;
  return [redNear(x+rw/2,y-2),redNear(x+rw/2,y+rh+2),redNear(x-2,y+rh/2),redNear(x+rw+2,y+rh/2)];
}
