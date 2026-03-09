const imageInput = document.getElementById('imageInput');
const colorsRange = document.getElementById('colors');
const colorsOut = document.getElementById('colorsOut');
const blockRange = document.getElementById('blockSize');
const blockOut = document.getElementById('blockOut');
const convertBtn = document.getElementById('convertBtn');
const downloadBtn = document.getElementById('downloadBtn');
const downloadLegendBtn = document.getElementById('downloadLegendBtn');
const resultCanvas = document.getElementById('resultCanvas');
const swatches = document.getElementById('swatches');
const styleSelect = document.getElementById('styleSelect');

let loadedImage = null;

colorsOut.textContent = colorsRange.value;
blockOut.textContent = blockRange.value;

colorsRange.addEventListener('input', ()=> colorsOut.textContent = colorsRange.value);
blockRange.addEventListener('input', ()=> blockOut.textContent = blockRange.value);

imageInput.addEventListener('change', handleFile);
convertBtn.addEventListener('click', () => { if(loadedImage) convert(); });
downloadBtn.addEventListener('click', downloadImage);
downloadLegendBtn.addEventListener('click', downloadLegend);

function handleFile(e){
	const file = e.target.files && e.target.files[0];
	if(!file) return;
	const url = URL.createObjectURL(file);
	const img = new Image();
	img.onload = ()=>{
		loadedImage = img;
		// auto-convert small preview
		convert();
		URL.revokeObjectURL(url);
	};
	img.src = url;
}

function convert(){
	const maxDim = 900;
	let w = loadedImage.width, h = loadedImage.height;
	if(Math.max(w,h) > maxDim){
		const scale = maxDim / Math.max(w,h);
		w = Math.round(w * scale);
		h = Math.round(h * scale);
	}

	const off = document.createElement('canvas');
	off.width = w; off.height = h;
	const ctx = off.getContext('2d');
	ctx.drawImage(loadedImage, 0, 0, w, h);
	const imgData = ctx.getImageData(0,0,w,h);

	const k = parseInt(colorsRange.value,10) || 8;
	const palette = quantizeKMeans(imgData, k);

	const block = parseInt(blockRange.value,10) || 16;
	const style = styleSelect ? styleSelect.value : 'squared';
	if(style === 'squared') renderPixelNumbered(off, palette, block);
	else renderOriginalStyle(off, palette, block);
	renderLegend(palette);
}

function quantizeKMeans(imageData, k){
	const data = imageData.data; const len = data.length/4;
	const sampleStep = Math.max(1, Math.floor(len/5000));
	const samples = [];
	for(let i=0;i<len;i+=sampleStep){
		const idx = i*4;
		samples.push([data[idx], data[idx+1], data[idx+2]]);
	}

	// init centers with random samples
	const centers = [];
	for(let i=0;i<k;i++){ centers.push(samples[Math.floor(Math.random()*samples.length)].slice()); }

	let assignments = new Array(samples.length);
	for(let iter=0; iter<12; iter++){
		let changed = false;
		// assign
		for(let i=0;i<samples.length;i++){
			let best=0, bd=1e9;
			for(let j=0;j<k;j++){
				const d = distSq(samples[i], centers[j]);
				if(d<bd){ bd=d; best=j; }
			}
			if(assignments[i] !== best){ assignments[i]=best; changed=true; }
		}
		if(!changed) break;
		// update centers
		const sums = Array.from({length:k}, ()=>[0,0,0,0]);
		for(let i=0;i<samples.length;i++){
			const a = assignments[i]; sums[a][0]+=samples[i][0]; sums[a][1]+=samples[i][1]; sums[a][2]+=samples[i][2]; sums[a][3]++;
		}
		for(let j=0;j<k;j++){
			if(sums[j][3]===0) continue;
			centers[j][0] = Math.round(sums[j][0]/sums[j][3]);
			centers[j][1] = Math.round(sums[j][1]/sums[j][3]);
			centers[j][2] = Math.round(sums[j][2]/sums[j][3]);
		}
	}

	// return palette as hex strings
	const palette = centers.map(c=>rgbToHex(c[0],c[1],c[2]));
	return palette;
}

function renderPixelNumbered(sourceCanvas, palette, block){
	const w = sourceCanvas.width, h = sourceCanvas.height;
	resultCanvas.width = w; resultCanvas.height = h;
	const outCtx = resultCanvas.getContext('2d');
	outCtx.clearRect(0,0,w,h);

	const sctx = sourceCanvas.getContext('2d');
	const sData = sctx.getImageData(0,0,w,h).data;

	const paletteRGB = palette.map(hex=>hexToRgb(hex));

	outCtx.fillStyle = '#fff'; outCtx.fillRect(0,0,w,h);
	outCtx.textAlign = 'center'; outCtx.textBaseline = 'middle';

	const fontBase = Math.max(10, Math.floor(block*0.6));
	outCtx.font = `${fontBase}px sans-serif`;

	for(let y=0;y<h;y+=block){
		for(let x=0;x<w;x+=block){
			// compute average color in block
			let r=0,g=0,b=0,cnt=0;
			for(let yy=y; yy<Math.min(h,y+block); yy++){
				for(let xx=x; xx<Math.min(w,x+block); xx++){
					const i = (yy*w + xx)*4; r+=sData[i]; g+=sData[i+1]; b+=sData[i+2]; cnt++;
				}
			}
			r=Math.round(r/cnt); g=Math.round(g/cnt); b=Math.round(b/cnt);
			// find nearest palette color
			let best=0, bd=1e9;
			for(let i=0;i<paletteRGB.length;i++){
				const d = (r-paletteRGB[i].r)*(r-paletteRGB[i].r) + (g-paletteRGB[i].g)*(g-paletteRGB[i].g) + (b-paletteRGB[i].b)*(b-paletteRGB[i].b);
				if(d<bd){ bd=d; best=i; }
			}
			// compute grayscale value from palette luminance (0-255)
			const lum = Math.round(paletteRGB[best].r*0.299 + paletteRGB[best].g*0.587 + paletteRGB[best].b*0.114);
			const gray = lum; // 0..255
			outCtx.fillStyle = `rgb(${gray},${gray},${gray})`;
			outCtx.fillRect(x,y,block,block);

			// draw number with contrasting color
			const num = (best+1).toString();
			outCtx.fillStyle = gray > 128 ? '#000' : '#fff';
			outCtx.fillText(num, x + block/2, y + block/2);
		}
	}
}

function renderOriginalStyle(sourceCanvas, palette, block){
	const w = sourceCanvas.width, h = sourceCanvas.height;
	resultCanvas.width = w; resultCanvas.height = h;
	const outCtx = resultCanvas.getContext('2d');
	const sctx = sourceCanvas.getContext('2d');
	const sImg = sctx.getImageData(0,0,w,h);
	const sData = sImg.data;

	const paletteRGB = palette.map(hex=>hexToRgb(hex));
	// cache nearest index per pixel to reuse for edges and numbers
	const indexMap = new Uint8Array(w*h);
	for(let i=0;i<w*h;i++){
		const idx = i*4;
		const r = sData[idx], g = sData[idx+1], b = sData[idx+2];
		let best=0, bd=1e9;
		for(let j=0;j<paletteRGB.length;j++){
			const pr = paletteRGB[j];
			const d = (r-pr.r)*(r-pr.r) + (g-pr.g)*(g-pr.g) + (b-pr.b)*(b-pr.b);
			if(d<bd){ bd=d; best=j; }
		}
		indexMap[i] = best;
	}

	// build edge mask: mark pixels that border a different palette index
	const edgeMask = new Uint8Array(w*h);
	for(let y=0;y<h;y++){
		for(let x=0;x<w;x++){
			const i = y*w + x;
			const cur = indexMap[i];
			let isEdge = false;
			if(x < w-1 && indexMap[i+1] !== cur) isEdge = true;
			if(y < h-1 && indexMap[i+w] !== cur) isEdge = true;
			if(x > 0 && indexMap[i-1] !== cur) isEdge = true;
			if(y > 0 && indexMap[i-w] !== cur) isEdge = true;
			edgeMask[i] = isEdge ? 1 : 0;
		}
	}

	// draw faded original image (so user can see shapes/colors faintly)
	outCtx.clearRect(0,0,w,h);
	outCtx.globalAlpha = 0.35;
	outCtx.drawImage(sourceCanvas, 0, 0);
	outCtx.globalAlpha = 1;

	// draw edges (thin dark lines) to mark region borders
	outCtx.fillStyle = 'rgba(0,0,0,0.9)';
	const edgeThickness = Math.max(1, Math.floor(block/8));
	if(edgeThickness === 1){
		// draw individual pixels
		for(let y=0;y<h;y++){
			for(let x=0;x<w;x++){
				const i = y*w + x;
				if(edgeMask[i]) outCtx.fillRect(x, y, 1, 1);
			}
		}
	} else {
		// draw small rectangles to emulate thicker strokes
		for(let y=0;y<h;y++){
			for(let x=0;x<w;x++){
				const i = y*w + x;
				if(edgeMask[i]) outCtx.fillRect(x-edgeThickness/2, y-edgeThickness/2, edgeThickness, edgeThickness);
			}
		}
	}

	// compute connected regions (4-connected) on indexMap and place one label per region
	const compMap = new Int32Array(w*h);
	compMap.fill(-1);
	const comps = [];
	const stack = [];
	for(let i=0;i<w*h;i++){
		if(compMap[i] !== -1) continue;
		const target = indexMap[i];
		// flood fill
		let sumx = 0, sumy = 0, count = 0;
		stack.length = 0;
		compMap[i] = comps.length;
		stack.push(i);
		while(stack.length){
			const p = stack.pop();
			const py = Math.floor(p / w);
			const px = p - py*w;
			sumx += px; sumy += py; count++;
			// neighbors
			const n1 = p-1, n2 = p+1, n3 = p-w, n4 = p+w;
			if(px > 0 && compMap[n1] === -1 && indexMap[n1] === target){ compMap[n1] = comps.length; stack.push(n1); }
			if(px < w-1 && compMap[n2] === -1 && indexMap[n2] === target){ compMap[n2] = comps.length; stack.push(n2); }
			if(py > 0 && compMap[n3] === -1 && indexMap[n3] === target){ compMap[n3] = comps.length; stack.push(n3); }
			if(py < h-1 && compMap[n4] === -1 && indexMap[n4] === target){ compMap[n4] = comps.length; stack.push(n4); }
		}
		comps.push({index: target, sumx, sumy, count});
	}

	// draw one label per sufficiently large connected region
	outCtx.textAlign = 'center'; outCtx.textBaseline = 'middle';
	const fontBase = Math.max(10, Math.floor(block*0.6));
	outCtx.font = `${fontBase}px sans-serif`;
	const minArea = Math.max(50, Math.floor((block*block)/2));
	for(let id=0; id<comps.length; id++){
		const c = comps[id];
		if(c.count < minArea) continue; // skip tiny specks
		const cx = Math.round(c.sumx / c.count);
		const cy = Math.round(c.sumy / c.count);
		const text = (c.index+1).toString();
		outCtx.fillStyle = 'rgba(255,255,255,0.9)';
		const pad = Math.max(6, Math.floor(block*0.35));
		outCtx.beginPath();
		outCtx.arc(cx, cy, pad, 0, Math.PI*2);
		outCtx.fill();
		outCtx.fillStyle = '#000';
		outCtx.fillText(text, cx, cy);
	}
}

function renderLegend(palette){
	swatches.innerHTML = '';
	palette.forEach((hex,i)=>{
		const el = document.createElement('div'); el.className='swatch';
		const box = document.createElement('div'); box.className='box'; box.style.background = hex;
		const label = document.createElement('div'); label.textContent = `${i+1} — ${hex}`;
		el.appendChild(box); el.appendChild(label);
		swatches.appendChild(el);
	});
}

function downloadImage(){
	if(!resultCanvas.width) return;
	const a = document.createElement('a'); a.download = 'color-by-number.png';
	a.href = resultCanvas.toDataURL('image/png'); a.click();
}

function downloadLegend(){
	const svgParts = ['<svg xmlns="http://www.w3.org/2000/svg" width="300" height="', (swatches.children.length*40+20), '">'];
	Array.from(swatches.children).forEach((s,i)=>{
		const color = s.querySelector('.box').style.background;
		const y = 10 + i*40;
		svgParts.push(`<rect x="10" y="${y}" width="32" height="32" fill="${color}" stroke="#ccc"/>`);
		svgParts.push(`<text x="54" y="${y+20}" font-family="sans-serif" font-size="14">${i+1} — ${color}</text>`);
	});
	svgParts.push('</svg>');
	const svg = svgParts.join('');
	const blob = new Blob([svg], {type:'image/svg+xml'});
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a'); a.href = url; a.download = 'palette-legend.svg'; a.click();
	URL.revokeObjectURL(url);
}

// helpers
function distSq(a,b){ return (a[0]-b[0])**2 + (a[1]-b[1])**2 + (a[2]-b[2])**2; }
function rgbToHex(r,g,b){ return '#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join(''); }
function hexToRgb(hex){
	const h = hex.replace('#',''); return {r: parseInt(h.substring(0,2),16), g: parseInt(h.substring(2,4),16), b: parseInt(h.substring(4,6),16)};
}

