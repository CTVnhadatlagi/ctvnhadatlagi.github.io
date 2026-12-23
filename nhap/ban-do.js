/* Bản đồ trong form nhập lô: kéo ghim, chấm và kéo góc ranh đất, đọc tọa độ góc từ ảnh sổ.
   Ảnh sổ được đọc ngay trên máy, không gửi cho dịch vụ đọc chữ nào. */
(function(){
  "use strict";
  var LIB={
    leafletJs:["https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js","sha384-NElt3Op+9NBMCYaef5HxeJmU4Xeard/Lku8ek6hoPTvYkQPh3zLIrJP7KiRocsxO"],
    leafletCss:["https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css","sha384-c6Rcwz4e4CITMbu/NBmnNS8yN2sC3cUElMEMfP3vqqKFp7GOYaaBBCqmaWBjmkjb"],
    proj4:["https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.11.0/proj4.js","sha384-BIsA8GBrihzaRmijjpqTCihj8D5Vox3hyBFg9sJiTGAEOv6KusZ8QOCKbTFEAfhm"],
    tesseract:["https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js","sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F"]
  };
  var ESRI="https://server.arcgisonline.com/ArcGIS/rest/services/";
  var LAGI=[10.6610,107.7700],MAX_CORNERS=40;
  var cache={};
  function lib(name){
    if(cache[name])return cache[name];
    cache[name]=new Promise(function(ok,no){
      var css=/Css$/.test(name),e=document.createElement(css?"link":"script");
      if(css){e.rel="stylesheet";e.href=LIB[name][0]}else e.src=LIB[name][0];
      e.integrity=LIB[name][1];e.crossOrigin="anonymous";
      e.onload=ok;e.onerror=function(){cache[name]=null;e.remove();no(new Error("Không tải được "+name))};
      document.head.appendChild(e);
    });
    return cache[name];
  }
  function r6(n){return +(+n).toFixed(6)}

  /* ---- Hình học: đổi sang mét quanh góc đầu ---- */
  function toM(p,o){return [(p[1]-o[1])*111320*Math.cos(o[0]*Math.PI/180),(p[0]-o[0])*110574]}
  function areaOf(m){var s=0;m.forEach(function(a,i){var b=m[(i+1)%m.length];s+=a[0]*b[1]-b[0]*a[1]});return Math.abs(s)/2}
  function areaM2(pts){return pts.length<3?0:areaOf(pts.map(function(p){return toM(p,pts[0])}))}
  function crosses(m){
    function side(a,b,c){return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])}
    var n=m.length;
    for(var i=0;i<n;i++)for(var j=i+2;j<n;j++){
      if(i===0&&j===n-1)continue;
      var a=m[i],b=m[i+1],c=m[j],d=m[(j+1)%n];
      if(side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0)return true;
    }
    return false;
  }
  function good(pts){
    if(pts.length<3||pts.length>MAX_CORNERS)return false;
    var m=pts.map(function(p){return toM(p,pts[0])});
    return areaOf(m)>=1&&!crosses(m);
  }
  function center(pts){var a=0,b=0;pts.forEach(function(p){a+=p[0];b+=p[1]});return [a/pts.length,b/pts.length]}

  /* ---- Tách tọa độ từ link Google Maps ---- */
  function fromLink(s){
    try{s=decodeURIComponent(s)}catch(e){}
    var N="(-?\\d{1,3}\\.\\d{3,})",m=new RegExp("!3d"+N+"!4d"+N).exec(s)||new RegExp("[?&](?:q|query|ll|destination)=(?:loc:)?"+N+",\\s*\\+?"+N).exec(s)||
      new RegExp("@"+N+","+N).exec(s)||new RegExp("^\\s*"+N+"\\s*,\\s*"+N+"\\s*$").exec(s);
    if(!m)return null;
    var la=+m[1],lo=+m[2];
    return la>8&&la<24&&lo>102&&lo<110?[r6(la),r6(lo)]:null;
  }

  /* ---- Đọc bảng tọa độ VN-2000 trong ảnh sổ ----
     Mỗi dòng: X (hướng bắc, 7 số) rồi Y (hướng đông, 6 số). Mất dấu phẩy vẫn đọc được. */
  function parseCorners(text){
    var rows=[];
    text.split(/\n/).forEach(function(line){
      var x=null,y=null;
      (line.match(/\d[\d.,]*/g)||[]).forEach(function(t){
        var d=t.replace(/\D/g,"");
        if(x===null){if(d.length>=7&&d.length<=10){var v=+(d.slice(0,7)+"."+(d.slice(7)||"0"));if(v>1130000&&v<1360000)x=v}}
        else if(y===null&&d.length>=6&&d.length<=9){var w=+(d.slice(0,6)+"."+(d.slice(6)||"0"));if(w>300000&&w<700000)y=w}
      });
      if(x!==null&&y!==null)rows.push([x,y]);
    });
    if(rows.length>1){var a=rows[0],b=rows[rows.length-1];if(Math.abs(a[0]-b[0])<.02&&Math.abs(a[1]-b[1])<.02){rows.pop();rows.closed=true}}
    return rows;
  }
  // Sổ cũ (Bình Thuận) và sổ mới (Lâm Đồng) dùng kinh tuyến trục khác nhau: thử cả hai, lấy cái rơi gần La Gi
  function toWgs(rows){
    var best=null;
    [108.5,107.75].forEach(function(lon0){
      var def="+proj=tmerc +lat_0=0 +lon_0="+lon0+" +k=0.9999 +x_0=500000 +y_0=0 +ellps=WGS84 +towgs84=-191.90441429,-39.30318279,-111.45032835,0.00928836,-0.01975479,0.00427372,0.252906278 +units=m +no_defs";
      var pts=rows.map(function(r){var p=window.proj4(def,"WGS84",[r[1],r[0]]);return [r6(p[1]),r6(p[0])]});
      var m=toM(center(pts),LAGI),d=Math.sqrt(m[0]*m[0]+m[1]*m[1]);
      if(d<40000&&(!best||d<best.d))best={pts:pts,d:d};
    });
    return best&&best.pts;
  }
  function checkRows(rows,expectM2){
    if(rows.length<3||rows.length>MAX_CORNERS||crosses(rows))return false;
    var a=areaOf(rows.map(function(r){return [r[0]-rows[0][0],r[1]-rows[0][1]]}));
    // Có diện tích thì phải khớp; chưa có thì bảng phải khép kín (dòng cuối lặp lại góc đầu), tránh sót góc
    return a>=10&&a<=500000&&(expectM2?Math.abs(a-expectM2)/expectM2<=.1:!!rows.closed);
  }
  // Làm sạch ảnh chụp: tách chữ khỏi nền vân, bỏ khung bảng và chấm nhiễu
  function clean(img){
    var w=img.width,h=img.height,n=w*h,i,c=document.createElement("canvas");c.width=w;c.height=h;
    var x=c.getContext("2d");x.drawImage(img,0,0);
    var d=x.getImageData(0,0,w,h),a=d.data,g=new Float32Array(n);
    for(i=0;i<n;i++)g[i]=.3*a[4*i]+.59*a[4*i+1]+.11*a[4*i+2];
    function blur(s,r){
      var W=w+1,I=new Float64Array(W*(h+1)),o=new Float32Array(n),p,q,t;
      for(q=0;q<h;q++)for(p=0,t=0;p<w;p++){t+=s[q*w+p];I[(q+1)*W+p+1]=I[q*W+p+1]+t}
      for(q=0;q<h;q++)for(p=0;p<w;p++){
        var x0=Math.max(0,p-r),x1=Math.min(w,p+r+1),y0=Math.max(0,q-r),y1=Math.min(h,q+r+1);
        o[q*w+p]=(I[y1*W+x1]-I[y0*W+x1]-I[y1*W+x0]+I[y0*W+x0])/((x1-x0)*(y1-y0));
      }
      return o;
    }
    g=blur(g,1);
    var m=blur(g,30),b=new Uint8Array(n),seen=new Uint8Array(n),st=new Int32Array(n),big=w*.08;
    for(i=0;i<n;i++)b[i]=g[i]<m[i]*.82?1:0;
    for(i=0;i<n;i++){
      if(!b[i]||seen[i])continue;
      var head=0,tail=0,x0=w,x1=0,y0=h,y1=0;st[tail++]=i;seen[i]=1;
      while(head<tail){
        var p=st[head++],px=p%w,py=(p/w)|0;
        if(px<x0)x0=px;if(px>x1)x1=px;if(py<y0)y0=py;if(py>y1)y1=py;
        for(var dy=-1;dy<=1;dy++)for(var dx=-1;dx<=1;dx++){
          var qx=px+dx,qy=py+dy,q=qy*w+qx;
          if(qx>=0&&qy>=0&&qx<w&&qy<h&&b[q]&&!seen[q]){seen[q]=1;st[tail++]=q}
        }
      }
      if(x1-x0>big||y1-y0>big||tail<6)for(var k=0;k<tail;k++)b[st[k]]=0;
    }
    for(i=0;i<n;i++)a[4*i]=a[4*i+1]=a[4*i+2]=b[i]?0:255;
    x.putImageData(d,0,0);return c;
  }
  function loadImg(blob){return new Promise(function(ok,no){
    var u=URL.createObjectURL(blob),im=new Image();
    im.onload=function(){URL.revokeObjectURL(u);ok(im)};im.onerror=function(){URL.revokeObjectURL(u);no(new Error("Ảnh hỏng"))};im.src=u;
  })}
  function readSo(blob,expectM2){
    var worker=null,timer,dead=false;
    var job=Promise.all([lib("tesseract"),lib("proj4")]).then(function(){
      return window.Tesseract.createWorker("eng",1,{logger:function(){}});
    }).then(function(w){
      if(dead){w.terminate();return null}
      worker=w;
      function pass(src){
        if(dead)return Promise.resolve(null);
        return w.setParameters({tessedit_char_whitelist:"0123456789., ",tessedit_pageseg_mode:"6",preserve_interword_spaces:"1"})
          .then(function(){return dead?null:w.recognize(src,{rotateAuto:true})}).then(function(r){
            if(!r||dead)return null;
            var rows=parseCorners(r.data.text);
            return checkRows(rows,expectM2)?toWgs(rows):null;
          });
      }
      return loadImg(blob).then(function(im){return pass(clean(im))}).then(function(p){return p||pass(blob)});
    });
    var limit=new Promise(function(_,no){timer=setTimeout(function(){no(new Error("Quá lâu"))},90000)});
    function end(){dead=true;clearTimeout(timer);if(worker){worker.terminate();worker=null}}
    return Promise.race([job,limit]).then(function(p){end();return p},function(e){end();throw e});
  }

  /* ---- Bản đồ ---- */
  window.BanDoNhap=function(o){
    var say=o.say||function(s){return s}; // đổi cách xưng hô theo người nhập
    var map=null,opening=null,pin=null,pts=[],drawing=false,dots=[],shape=null,L;
    function emit(){o.onChange({pin:pin,polygon:good(pts)?pts.map(function(p){return [r6(p[0]),r6(p[1])]}):null})}
    var pinMk=null;
    function dot(i){
      var mk=L.marker(pts[i],{draggable:true,zIndexOffset:500,icon:L.divIcon({className:"goc",html:"<i>"+(i+1)+"</i>",iconSize:[40,40],iconAnchor:[20,20]})});
      mk.on("drag",function(){var g=mk.getLatLng();pts[i]=[g.lat,g.lng];drawShape();info()});
      mk.on("dragend",function(){syncPin();emit()});
      return mk.addTo(map);
    }
    function drawShape(){
      if(shape){shape.remove();shape=null}
      if(pts.length<2)return;
      var bad=pts.length>2&&!good(pts),st={color:bad?"#FF9F0A":"#fff",weight:3,fillColor:"#B3121B",fillOpacity:.35,interactive:false,dashArray:bad?"6 6":null};
      shape=(pts.length>2?L.polygon(pts,st):L.polyline(pts,st)).addTo(map);
    }
    function syncPin(){if(good(pts)){var c=center(pts);pin=[r6(c[0]),r6(c[1])]}}
    function info(){
      var t;
      if(drawing||pts.length){
        if(!pts.length)t="Bác chạm vào từng góc lô đất, đi vòng quanh mép lô.";
        else if(pts.length<3)t="Đã chấm "+pts.length+" góc. Chạm tiếp góc kế bên.";
        else if(!good(pts))t="Đường ranh đang cắt chéo nhau. Bác kéo lại các góc, hoặc bấm Vẽ lại.";
        else t="Ranh có "+pts.length+" góc, khoảng "+Math.round(areaM2(pts)).toLocaleString("vi-VN")+" m². Góc nào lệch thì kéo lại cho đúng.";
      }else t=pin?"Ghim đỏ lệch chỗ thì bác kéo nó về đúng lô đất.":"Bác chạm vào chỗ lô đất trên bản đồ.";
      o.info.textContent=say(t);
      o.tools.style.display=drawing||pts.length?"":"none";
      o.draw.style.display=drawing||pts.length?"none":"";
      o.done.style.display=drawing&&good(pts)?"":"none";
      o.undo.disabled=o.redo.disabled=!pts.length;
      o.undo.textContent="Xóa góc cuối";
    }
    function render(){
      if(!map)return;
      dots.forEach(function(d){d.remove()});dots=pts.map(function(_,i){return dot(i)});
      drawShape();
      if(pinMk){pinMk.remove();pinMk=null}
      if(pin&&!drawing&&!pts.length){
        pinMk=L.marker(pin,{draggable:true,icon:L.divIcon({className:"ghim",html:"<i></i>",iconSize:[44,54],iconAnchor:[22,50]})}).addTo(map);
        pinMk.on("dragend",function(){var g=pinMk.getLatLng();pin=[r6(g.lat),r6(g.lng)];emit()});
      }
      info();
    }
    function look(){
      if(!map)return;
      if(pts.length>1)map.fitBounds(pts,{padding:[45,45],maxZoom:20,animate:false});
      else map.setView(pin||LAGI,pin?18:14,{animate:false});
    }
    function open(){
      o.wrap.style.display="";
      if(map){map.invalidateSize();return Promise.resolve()}
      if(opening)return opening;
      o.info.textContent="Đang mở bản đồ...";
      opening=Promise.all([lib("leafletCss"),lib("leafletJs")]).then(function(){
        L=window.L;
        map=L.map(o.map,{maxZoom:20,scrollWheelZoom:false,doubleClickZoom:false}).setView(LAGI,14);
        map.attributionControl.setPrefix(false);
        L.tileLayer(ESRI+"World_Imagery/MapServer/tile/{z}/{y}/{x}",{maxZoom:20,maxNativeZoom:18,attribution:"© Esri"}).addTo(map);
        L.tileLayer(ESRI+"Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",{maxZoom:20,maxNativeZoom:17}).addTo(map);
        map.on("click",function(e){
          var p=[r6(e.latlng.lat),r6(e.latlng.lng)];
          if(drawing){if(pts.length>=MAX_CORNERS)return;pts.push(p);syncPin()}
          else if(pts.length)return;
          else pin=p;
          render();emit();
        });
        opening=null;render();look();
      }).catch(function(){opening=null;o.info.textContent=say("Chưa mở được bản đồ. Bác kiểm tra mạng rồi bấm lại nhé.")});
      return opening;
    }
    function setPin(p,keep){pin=p;if(!keep)pts=[];drawing=false;render();look();emit();return open()}
    function setPolygon(p){pts=p.map(function(q){return [+q[0],+q[1]]});drawing=false;syncPin();render();emit();return open().then(look)}
    o.draw.onclick=function(){drawing=true;open().then(render)};
    o.undo.onclick=function(){pts.pop();drawing=true;syncPin();render();emit()};
    o.redo.onclick=function(){pts=[];drawing=true;render();emit()};
    o.cancel.onclick=function(){pts=[];drawing=false;render();emit()};
    o.done.onclick=function(){drawing=false;render();look()};
    return {open:open,setPin:setPin,setPolygon:setPolygon,restore:function(p,poly){pin=p;pts=poly||[];if(p||poly)open()},
      unfinished:function(){return pts.length>0&&!good(pts)}};
  };
  window.BanDoNhap.fromLink=fromLink;
  window.BanDoNhap.readSo=readSo;
  window.BanDoNhap._test={parseCorners:parseCorners,toWgs:toWgs,checkRows:checkRows,lib:lib,good:good,areaM2:areaM2};
})();
