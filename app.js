const express = require('express');
const bodyParser = require('body-parser');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const multer = require('multer');
const app = express();

const upload = multer({ storage: multer.memoryStorage() });

app.use(bodyParser.urlencoded({ extended: true, limit: '10mb' }));
app.use(bodyParser.json({ limit: '10mb' }));

let questionsList = [];

// ==========================================
// 🧠 HELPER FUNCTIONS
// ==========================================

function shuffleArray(array) {
    let currentIndex = array.length, randomIndex;
    while (currentIndex != 0) {
        randomIndex = Math.floor(Math.random() * currentIndex);
        currentIndex--;
        [array[currentIndex], array[randomIndex]] = [array[randomIndex], array[currentIndex]];
    }
    return array;
}

function getSortedAndShuffledQuestions(list) {
    let mcqs = list.filter(q => q.type === 'mcq');
    let essays = list.filter(q => q.type !== 'mcq');
    mcqs = shuffleArray(JSON.parse(JSON.stringify(mcqs)));
    essays = shuffleArray(JSON.parse(JSON.stringify(essays)));
    return [...mcqs, ...essays];
}

// دالة الـ CSV "المرنة" عشان ما تضيعش ولا سؤال
function parseCSV(csvText) {
    const lines = csvText.split(/\r?\n/);
    const result = [];
    lines.forEach(line => {
        if (!line.trim()) return;
        const row = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(c => c.trim().replace(/^"|"$/g, '').replace(/""/g, '"'));
        
        if (row.length < 2) return; // سطر فاضي

        const question = row[0];
        const code = row[row.length - 1].toString().trim(); // الشفرة دايماً آخر عمود
        let ans = "";
        let letter = "";

        // فك الشفرة حسب نظامك
        if (code === "10000") { ans = row[1]; letter = "a"; }
        else if (code === "1000") { ans = row[2]; letter = "b"; }
        else if (code === "100") { ans = row[3]; letter = "c"; }
        else if (code === "10") { ans = row[4]; letter = "d"; }
        else if (code === "1") { ans = row[5]; letter = "e"; }
        else {
            // لو سؤال True/False (عمودين بس) والشفرة مش 10000
            ans = (code === "1000") ? row[2] : row[1];
            letter = (code === "1000") ? "b" : "a";
        }

        if (question) {
            result.push({
                type: 'mcq',
                question: question,
                answer: ans || "Not Found",
                ansLetter: letter,
                options: row.slice(1, row.length - 1).filter(o => o.trim() !== ""),
                explanation: "Code: " + code
            });
        }
    });
    return result;
}

// ==========================================
// 🏠 HOME PAGE (التصميم الأصلي بالمللي)
// ==========================================
app.get('/', (req, res) => {
    let displayList = [...questionsList].sort((a, b) => (a.type === 'mcq' ? -1 : 1));
    let listHtml = displayList.map((q, i) => `
        <div style="background:#fff; padding:20px; margin-bottom:15px; border-radius:10px; border-left: 6px solid ${q.type === 'mcq' ? '#8b5cf6' : '#10b981'}; box-shadow: 0 4px 6px rgba(0,0,0,0.05);">
            <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
                <span style="background:${q.type === 'mcq' ? '#ede9fe' : '#d1fae5'}; color:${q.type === 'mcq' ? '#5b21b6' : '#065f46'}; padding:4px 12px; border-radius:20px; font-size:12px; font-weight:bold; text-transform:uppercase;">${q.type}</span>
                <a href="/delete/${questionsList.indexOf(q)}" style="color:#ef4444; text-decoration:none; font-weight:bold; font-size:14px;">🗑 Delete</a>
            </div>
            <h3 style="margin:0 0 10px 0; color:#1e293b; font-size:1.1em;">${i+1}. ${q.question}</h3>
            ${q.type === 'mcq' ? `<div style="font-size:0.95em; color:#64748b; margin-bottom:8px;"><strong>Options:</strong> ${q.options.join(' | ')}</div>` : ''}
            <div style="font-size:0.95em; color:#059669; background:#ecfdf5; padding:8px; border-radius:6px; display:inline-block;"><strong>Correct:</strong> ${q.answer}</div>
        </div>
    `).join('');

    res.send(`
        <!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Ultimate Exam Creator V21</title>
        <style>
            body { font-family: 'Segoe UI', sans-serif; background: #f1f5f9; color: #1e293b; padding: 40px; max-width: 1100px; margin: auto; }
            h1 { text-align: center; color: #4338ca; margin-bottom: 40px; font-weight: 800; font-size: 2.5em; letter-spacing: -1px; }
            .grid-container { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-bottom: 40px; }
            .card { background: white; padding: 30px; border-radius: 16px; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
            label { display: block; font-weight: bold; margin-bottom: 8px; color: #475569; font-size: 0.9em; text-transform: uppercase; }
            input, textarea, select { width: 100%; padding: 12px; margin-bottom: 20px; border: 2px solid #e2e8f0; border-radius: 8px; box-sizing: border-box; font-size: 14px; }
            button { width: 100%; padding: 14px; border: none; border-radius: 8px; font-weight: bold; cursor: pointer; font-size: 15px; color: white; transition: 0.2s; }
            .download-section { background: #1e293b; padding: 40px; border-radius: 20px; color: white; margin-top: 40px; }
            .topic-input { background: #334155; border: 2px solid #475569; color: white; font-size: 1.2em; font-weight: bold; }
            .buttons-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; }
            .download-btn { padding: 18px; border-radius: 12px; text-decoration: none; color: white; font-weight: bold; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; transition: transform 0.2s; border: 1px solid rgba(255,255,255,0.1); }
            .btn-anki { background: linear-gradient(135deg, #7c3aed, #6d28d9); }
            .btn-pdf-u { background: linear-gradient(135deg, #f59e0b, #d97706); }
            .btn-pdf-s { background: linear-gradient(135deg, #10b981, #059669); }
            .btn-html { background: linear-gradient(135deg, #3b82f6, #2563eb); }
        </style>
        <script>
            function toggleType() { const type = document.getElementById('qType').value; document.getElementById('mcq-opts').style.display = type === 'mcq' ? 'block' : 'none'; }
            function updateFilenames() {
                let topic = document.getElementById('topicName').value.trim() || "Exam";
                document.getElementById('lnk-anki').href = '/download-anki?topic=' + encodeURIComponent(topic);
                document.getElementById('lnk-pdf-u').href = '/download-pdf-unsolved?topic=' + encodeURIComponent(topic);
                document.getElementById('lnk-pdf-s').href = '/download-pdf-solved?topic=' + encodeURIComponent(topic);
                document.getElementById('lnk-html').href = '/download-html?topic=' + encodeURIComponent(topic);
            }
        </script></head><body><h1>✨ Ultimate Exam Creator</h1>
        <div class="grid-container">
            <div class="card" style="border-top: 5px solid #6366f1;">
                <h2 style="margin-top:0; color:#4338ca;">✍️ Add Question</h2>
                <form action="/add" method="POST">
                    <label>Question Type</label><select name="type" id="qType" onchange="toggleType()"><option value="mcq">Multiple Choice</option><option value="essay">Essay / Written</option></select>
                    <label>Question Text</label><input type="text" name="question" required placeholder="Type your question here...">
                    <div id="mcq-opts"><label>Options</label>
                        ${[0,1,2,3].map(i => `<div style="display:flex; gap:10px; margin-bottom:10px;"><input type="radio" name="idx" value="${i}" ${i===0?'checked':''} style="width:auto; margin:0;"><input type="text" name="opts[]" placeholder="Option ${String.fromCharCode(65+i)}" style="margin:0;"></div>`).join('')}
                    </div>
                    <label>Answer / Explanation</label><textarea name="expl" rows="2" placeholder="Explanation..."></textarea>
                    <button style="background: #6366f1;">➕ Add to List</button>
                </form>
            </div>
            <div style="display:flex; flex-direction:column; gap:30px;">
                <div class="card" style="border-top: 5px solid #ec4899;">
                    <h2>🤖 Import JSON</h2>
                    <form action="/import-json" method="POST" enctype="multipart/form-data">
                        <input type="file" name="jsonFile" accept=".json" style="margin-bottom:10px;">
                        <textarea name="jsonInput" rows="2" placeholder='[{"type":"mcq",...}]'></textarea>
                        <button style="background: #ec4899;">📥 Import JSON</button>
                    </form>
                </div>
                <div class="card" style="border-top: 5px solid #10b981;">
                    <h2>📊 Import CSV</h2>
                    <form action="/import-csv" method="POST" enctype="multipart/form-data">
                        <input type="file" name="csvFile" accept=".csv" style="margin-bottom:10px;">
                        <textarea name="csvInput" rows="2" placeholder="A=Q, B-F=Opts, G=Code (10000...)"></textarea>
                        <button style="background: #10b981;">📥 Import CSV</button>
                    </form>
                </div>
            </div>
        </div>
        <div class="card"><div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;"><h2>📝 Question Bank (${questionsList.length})</h2><a href="/clear" style="color:#ef4444; font-weight:bold; text-decoration:none;">🗑 Clear All</a></div><div style="max-height:500px; overflow-y:auto;">${listHtml}</div></div>
        <div class="download-section">
            <label>📂 Topic Name:</label><input type="text" id="topicName" class="topic-input" placeholder="e.g. Lec1" onkeyup="updateFilenames()">
            <div class="buttons-grid">
                <a id="lnk-anki" href="/download-anki?topic=Exam" class="download-btn btn-anki">🗂 Anki CSV</a>
                <a id="lnk-pdf-u" href="/download-pdf-unsolved?topic=Exam" class="download-btn btn-pdf-u">📄 PDF (Questions)</a>
                <a id="lnk-pdf-s" href="/download-pdf-solved?topic=Exam" class="download-btn btn-pdf-s">📄 PDF (Solved)</a>
                <a id="lnk-html" href="/download-html?topic=Exam" class="download-btn btn-html">🌐 Interactive Exam</a>
            </div>
        </div></body></html>
    `);
});

// ==========================================
// 🛠️ DATA HANDLING & PDF (REPAIRED)
// ==========================================
app.post('/add', (req, res) => {
    let { type, question, expl, opts, idx } = req.body;
    let validOpts = type === 'mcq' ? opts.filter(o => o && o.trim()) : [];
    let ans = type === 'mcq' ? opts[idx] : expl;
    questionsList.push({ type, question, options: validOpts, answer: ans, explanation: expl || ans });
    res.redirect('/');
});

app.post('/import-json', upload.single('jsonFile'), (req, res) => {
    try { let c = req.file ? req.file.buffer.toString('utf8') : req.body.jsonInput; if (c) questionsList = questionsList.concat(JSON.parse(c)); } catch(e) {}
    res.redirect('/');
});

app.post('/import-csv', upload.single('csvFile'), (req, res) => {
    try { let c = req.file ? req.file.buffer.toString('utf8') : req.body.csvInput; if (c) questionsList = questionsList.concat(parseCSV(c)); } catch(e) {}
    res.redirect('/');
});

app.get('/clear', (req, res) => { questionsList = []; res.redirect('/'); });
app.get('/delete/:id', (req, res) => { questionsList.splice(req.params.id, 1); res.redirect('/'); });

// PDF FIX (Prevent Overlap & Answer Key Table)
app.get('/download-pdf-unsolved', (req, res) => createFixedPDF(res, req.query.topic, false));
app.get('/download-pdf-solved', (req, res) => createFixedPDF(res, req.query.topic, true));

function createFixedPDF(res, topic, showAnswer) {
    const doc = new PDFDocument({ margin: 50 });
    const name = showAnswer ? `${topic}_solved.pdf` : `${topic}_questions.pdf`;
    res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `attachment; filename=${name}`); doc.pipe(res);
    doc.fontSize(24).fillColor('#4338ca').text(topic || 'Exam', { align: 'center' }); doc.moveDown(2);
    let pdfQuestions = getSortedAndShuffledQuestions(questionsList);
    let key = [];
    pdfQuestions.forEach((q, i) => {
        const qH = doc.heightOfString(`${i+1}. ${q.question}`, { width: 480 });
        if (doc.y + qH + 60 > 750) doc.addPage();
        doc.fillColor('#1e293b').fontSize(12).text(`${i+1}. ${q.question}`, { width: 480 }); doc.moveDown(0.5);
        if (q.type === 'mcq') {
            q.options.forEach((opt, idx) => { doc.fillColor('#475569').fontSize(11).text(`${String.fromCharCode(97+idx)}) ${opt}`, { indent: 20 }); });
            key.push({ n: i + 1, a: q.ansLetter || '?' });
        } else { doc.moveDown(1.5); key.push({ n: i + 1, a: 'Essay' }); }
        if (showAnswer) { doc.moveDown(0.5); doc.fillColor('#166534').fontSize(10).text(`Ans: ${q.answer}`, { indent: 20 }); }
        doc.moveDown(1.5);
    });
    if (!showAnswer && key.length > 0) {
        doc.addPage(); doc.fontSize(18).fillColor('#4338ca').text('Answer Key', { align: 'center' }); doc.moveDown();
        let x = 50, y = doc.y; key.forEach((item) => {
            if (y > 700) { doc.addPage(); y = 50; } doc.fontSize(10).fillColor('#1e293b').text(`${item.n}: (${item.a})`, x, y);
            x += 100; if (x > 500) { x = 50; y += 20; }
        });
    }
    doc.end();
}

app.get('/download-anki', (req, res) => {
    const topic = req.query.topic || 'Exam';
    let csv = `Question,Option_A,Option_B,Option_C,Option_D,Answer,Explanation,Tags\n`;
    questionsList.forEach(q => {
        const opts = q.options || [];
        const a = opts[0] ? `"a) ${opts[0].replace(/"/g, '""')}"` : '""';
        const b = opts[1] ? `"b) ${opts[1].replace(/"/g, '""')}"` : '""';
        const c = opts[2] ? `"c) ${opts[2].replace(/"/g, '""')}"` : '""';
        const d = opts[3] ? `"d) ${opts[3].replace(/"/g, '""')}"` : '""';
        csv += `"${q.question.replace(/"/g, '""')}",${a},${b},${c},${d},"${q.answer.replace(/"/g, '""')}","${q.explanation.replace(/"/g, '""')}","${topic}"\n`;
    });
    res.setHeader('Content-Type', 'text/csv'); res.setHeader('Content-Disposition', `attachment; filename=${topic}_anki.csv`); res.send(csv);
});

// Interactive HTML (النسخة الأصلية V21 بالكامل)
app.get('/download-html', (req, res) => {
    const topic = req.query.topic || 'Exam';
    let htmlQuestions = getSortedAndShuffledQuestions(questionsList);
    htmlQuestions.forEach(q => { if(q.type === 'mcq') q.options = shuffleArray(q.options); });
    res.setHeader('Content-Type', 'text/html'); res.setHeader('Content-Disposition', `attachment; filename=${topic}_interactive.html`);
    res.send(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${topic}</title><style>body{font-family:'Segoe UI';background:#f8fafc;padding:20px;max-width:850px;margin:auto}.controls{background:white;padding:15px;border-radius:12px;display:flex;justify-content:space-between;position:sticky;top:10px;box-shadow:0 4px 15px rgba(0,0,0,0.08);z-index:100;border:1px solid #e2e8f0}.timer{font-size:1.6em;font-weight:bold;color:#059669;font-family:monospace}.card{background:white;padding:30px;border-radius:12px;margin-bottom:25px;border:1px solid #e2e8f0}.option{padding:15px;margin:10px 0;border:2px solid #e2e8f0;border-radius:10px;cursor:pointer;transition:0.2s}.option:hover{background:#f1f5f9;border-color:#cbd5e1}.option.selected{background:#e0f2fe;border-color:#3b82f6}.correct{background:#dcfce7!important;border-color:#10b981!important}.wrong{background:#fee2e2!important;border-color:#ef4444!important}.hidden{display:none}.btn-eval{padding:10px 20px;border:none;border-radius:8px;cursor:pointer;color:white;font-weight:bold;margin-right:10px}.btn-right{background:#10b981}.btn-wrong{background:#ef4444}.finish-btn{width:100%;padding:20px;background:#10b981;color:white;border:none;font-size:1.5em;font-weight:bold;cursor:pointer;border-radius:12px;margin-top:30px}.export-btn{width:100%;padding:15px;background:#b91c1c;color:white;border:none;margin-top:15px;cursor:pointer;border-radius:12px;font-weight:bold;font-size:1.1em}</style></head><body><div style="text-align:center"><h1>${topic}</h1><p>Interactive Assessment</p></div><div class="controls"><div>Mode: <strong id="mode-txt">Waiting</strong></div><div id="timer" class="timer">00:00</div></div><div id="start-screen" style="text-align:center;margin-top:50px"><button onclick="start(true)" style="padding:20px 40px;background:#ef4444;color:white;border:none;border-radius:12px;font-size:1.2em;cursor:pointer">Exam Mode</button><button onclick="start(false)" style="padding:20px 40px;background:#3b82f6;color:white;border:none;border-radius:12px;font-size:1.2em;cursor:pointer;margin-left:20px">Practice Mode</button></div><div id="quiz-area" class="hidden"></div><button id="submit" class="hidden finish-btn" onclick="finish()">Finish & Check Score</button><button id="export" class="hidden export-btn" onclick="exportWrong()">Export Mistakes (Anki CSV)</button><script>const data=${JSON.stringify(htmlQuestions)};const topic="${topic}";let isExam=false,timer,sec=0,userMCQAns={},essayScores={};function start(mode){isExam=mode;document.getElementById('start-screen').classList.add('hidden');document.getElementById('quiz-area').classList.remove('hidden');document.getElementById('submit').classList.remove('hidden');document.getElementById('mode-txt').innerHTML=isExam?'Exam':'Practice';timer=setInterval(()=>{sec++;let m=Math.floor(sec/60).toString().padStart(2,'0'),s=(sec%60).toString().padStart(2,'0');document.getElementById('timer').innerText=m+':'+s},1000);render();}function render(){const c=document.getElementById('quiz-area');c.innerHTML='';data.forEach((q,i)=>{let h='<div class="card" id="q-'+i+'"><h3>'+(i+1)+'. '+q.question+'</h3>';if(q.type==='mcq'){q.options.forEach(o=>{h+='<div class="option" onclick="selMCQ('+i+',this,\\''+o.replace(/'/g,"\\\\'")+'\\',\\''+q.answer.replace(/'/g,"\\\\'")+'\\')">'+o+'</div>'});h+='<div id="fb-'+i+'" class="hidden" style="margin-top:10px;padding:10px;border-radius:5px"></div>';}else{h+='<div style="font-style:italic;color:#666;margin-bottom:10px">Think answer...</div><button onclick="document.getElementById(\\'ans-'+i+'\\').classList.remove(\\'hidden\\')">Show Answer</button>';h+='<div id="ans-'+i+'" class="hidden" style="margin-top:15px;padding:15px;background:#f0f9ff;font-weight:bold">'+q.answer+'<br><br>'+q.explanation+'<br><div style="margin-top:10px"><button class="btn-eval btn-right" onclick="essayScores['+i+']=1;this.parentElement.innerHTML=\\'Marked Correct\\'">Right</button><button class="btn-eval btn-wrong" onclick="essayScores['+i+']=0;this.parentElement.innerHTML=\\'Marked Wrong\\'">Wrong</button></div></div>';}h+='</div>';c.innerHTML+=h;});}function selMCQ(i,el,opt,cor){userMCQAns[i]=opt;let p=document.getElementById('q-'+i),os=p.getElementsByClassName('option');for(let o of os)o.classList.remove('selected');el.classList.add('selected');if(!isExam){for(let o of os){o.classList.add('disabled');o.onclick=null;if(o.innerText===cor)o.classList.add('correct');if(o.innerText===opt&&opt!==cor)o.classList.add('wrong')}let fb=document.getElementById('fb-'+i);fb.classList.remove('hidden');fb.style.background=opt===cor?'#dcfce7':'#fee2e2';fb.innerHTML=opt===cor?'Correct!':'Wrong. Correct: '+cor;}}function finish(){clearInterval(timer);let sc=0,tot=data.length;data.forEach((q,i)=>{if(q.type==='mcq'){if(isExam){let fb=document.getElementById('fb-'+i);fb.classList.remove('hidden');let isR=(userMCQAns[i]===q.answer);if(isR)sc++;fb.style.background=isR?'#dcfce7':'#fee2e2';fb.innerHTML=isR?'Correct!':'Wrong. Your: '+(userMCQAns[i]||'None')+'<br>Correct: '+q.answer;}else{if(userMCQAns[i]===q.answer)sc++;}}else{if(essayScores[i]===1)sc++;}});alert('Score: '+Math.round((sc/tot)*100)+'% ('+sc+'/'+tot+')');document.getElementById('submit').classList.add('hidden');document.getElementById('export').classList.remove('hidden');window.scrollTo(0,0);}function exportWrong(){let csv="Question,Option_A,Option_B,Option_C,Option_D,Answer,Explanation,Tags\\n";let count=0;data.forEach((q,i)=>{let isWrong=false;if(q.type==='mcq'){if(userMCQAns[i]!==q.answer)isWrong=true;}else{if(essayScores[i]!==1)isWrong=true;}if(isWrong){count++;let qText='"'+q.question.replace(/"/g,'""')+'"';let optA="",optB="",optC="",optD="";if(q.type==='mcq'){if(q.options[0])optA='"a) '+q.options[0].replace(/"/g,'""')+'"';if(q.options[1])optB='"b) '+q.options[1].replace(/"/g,'""')+'"';if(q.options[2])optC='"c) '+q.options[2].replace(/"/g,'""')+'"';if(q.options[3])optD='"d) '+q.options[3].replace(/"/g,'""')+'"';}let ans='"'+q.answer.replace(/"/g,'""')+'"';let expl='"'+(q.explanation||"").replace(/"/g,'""')+'"';let tag='"'+topic+'_Mistake"';csv+=\`\${qText},\${optA},\${optB},\${optC},\${optD},\${ans},\${expl},\${tag}\\n\`;}});if(count===0)return alert("No mistakes!");let blob=new Blob([csv],{type:'text/csv'});let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=topic+"_mistakes_anki.csv";a.click();}</script></body></html>`);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server is running on port ${PORT}`));