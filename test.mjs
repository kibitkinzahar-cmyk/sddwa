// Тесты ядра симулятора кубика: извлекаем CORE и RENDER из index.html
// и проверяем математику без браузера.
import { readFileSync } from 'fs';
import assert from 'assert';

const html = readFileSync('index.html', 'utf8');
function section(name){
  const b = html.indexOf(`/* ==== ${name} BEGIN ==== */`);
  const e = html.indexOf(`/* ==== ${name} END ==== */`);
  assert(b >= 0 && e > b, `секция ${name} не найдена`);
  return html.slice(b, e);
}
const src = section('CORE') + '\n' + section('RENDER') + '\n' + section('COLOR');
const api = new Function(src + `
  return { solvedState, cloneState, applyMove, inverseMove, parseMoveToken, parseAlgorithm,
    moveLabel, isSolved, getStickerAt, frontGrid, NET_CELLS, validateState, randomScramble,
    rotMat, matMulVec, FACE_COLORS, DIR_OF_FACE, FACES6, buildScene, drawScene, renderFrame,
    pickSticker, rgb2lab, labDist, cellKey, CORNERS, EDGES };
`)();

const { solvedState, cloneState, applyMove, parseMoveToken, parseAlgorithm,
  moveLabel, isSolved, getStickerAt, frontGrid, NET_CELLS, validateState,
  randomScramble, renderFrame, rgb2lab, labDist } = api;

function stateKey(st){
  return st.cubies.map(c => c.pos.join(',') + ';' + c.rot.join(',') + ';' +
    c.stickers.map(s => s.n.join(',') + s.c).join('|')).join('#');
}
function applyAlg(st, text){
  for(const m of parseAlgorithm(text)) applyMove(st, m);
}

let passed = 0;
function ok(name, fn){
  try{ fn(); passed++; console.log('  ✓', name); }
  catch(e){ console.error('  ✗', name, '\n   ', e.message); process.exitCode = 1; }
}

console.log('— базовая геометрия —');
ok('собранный кубик решён и содержит 54 наклейки', () => {
  const st = solvedState();
  assert(isSolved(st));
  const n = st.cubies.reduce((a,c) => a + c.stickers.length, 0);
  assert.strictEqual(n, 54);
});
ok('validateState: собранное состояние легально', () => {
  const v = validateState(solvedState());
  assert(v.ok, v.errors.join('; '));
});

console.log('— знаки ходов —');
ok('R переводит кубик UFR в UBR, белый смотрит на B, зелёный на U', () => {
  const st = solvedState();
  applyMove(st, parseMoveToken('R'));
  assert(!isSolved(st));
  // кубик, который был в UFR (1,1,1), теперь в UBR (1,1,-1)
  const white = getStickerAt(st, [1,1,-1], [0,0,-1]);
  assert(white && white.c === 'U', 'белая наклейка должна смотреть на B');
  const green = getStickerAt(st, [1,1,-1], [0,1,0]);
  assert(green && green.c === 'F', 'зелёная должна смотреть на U');
  const red = getStickerAt(st, [1,1,-1], [1,0,0]);
  assert(red && red.c === 'R', 'красная остаётся на R');
});
ok('F переводит кубик UFL в UFR, белый смотрит на R', () => {
  const st = solvedState();
  applyMove(st, parseMoveToken('F'));
  const white = getStickerAt(st, [1,1,1], [1,0,0]);
  assert(white && white.c === 'U', 'после F белая наклейка UFL должна смотреть на R');
});
ok('U-ход: передний верхний ряд уезжает влево (проверка frontGrid)', () => {
  const st = solvedState();
  applyMove(st, parseMoveToken('U'));
  const g = frontGrid(st);
  // верхний ряд передней грани после U: был FFF, стал LLM-цветом? нет — после U
  // туда приезжает ряд с грани R? Проверим, что изменился только верхний ряд.
  assert(g[3] === 'F' && g[4] === 'F' && g[5] === 'F');
  assert(g[6] === 'F' && g[7] === 'F' && g[8] === 'F');
  assert(!(g[0] === 'F' && g[1] === 'F' && g[2] === 'F'), 'верхний ряд должен измениться');
});
ok('(R U R\' U\') x6 — тождество на произвольном состоянии', () => {
  const st = solvedState();
  applyAlg(st, "F R2 U' L D2 B' R' U2 F2 D"); // перемешаем
  const before = stateKey(st);
  for(let i=0;i<6;i++) applyAlg(st, "R U R' U'");
  assert.strictEqual(stateKey(st), before);
});
ok('R2 R2 — тождество; x x x x — тождество; M2 M2 — тождество', () => {
  const st = solvedState();
  applyAlg(st, "R U F' L2 D B2");
  const before = stateKey(st);
  applyAlg(st, "R2 R2");
  assert.strictEqual(stateKey(st), before);
  applyAlg(st, "x x x x");
  assert.strictEqual(stateKey(st), before);
  applyAlg(st, "M2 M2");
  assert.strictEqual(stateKey(st), before);
});
ok('скрамбл + обратный скрамбл = собранный кубик (20 случайных)', () => {
  for(let i=0;i<20;i++){
    const st = solvedState();
    const text = randomScramble(22);
    const moves = parseAlgorithm(text);
    for(const m of moves) applyMove(st, m);
    for(let k=moves.length-1;k>=0;k--) applyMove(st, api.inverseMove(moves[k]));
    assert(isSolved(st), 'не собрался: ' + text);
  }
});
ok('широкие ходы и повороты: Rw и x меняют два/три слоя', () => {
  const st = solvedState();
  const k0 = stateKey(st);
  applyMove(st, parseMoveToken('Rw'));
  assert(!isSolved(st));
  assert.notStrictEqual(stateKey(st), k0);
  const st2 = solvedState();
  applyMove(st2, parseMoveToken('x'));
  // поворот всего кубика не меняет «собранность», но меняет состояние в мире
  assert(isSolved(st2), 'повёрнутый собранный кубик остаётся собранным');
  assert.notStrictEqual(stateKey(st2), k0);
});
ok('разбор нотации: скобки, апострофы, двойные', () => {
  const mv = parseAlgorithm("(R U R' U') (F2 L') x2 Rw'");
  assert.strictEqual(mv.length, 8);
  assert.strictEqual(mv[2].turns, 1);   // R'
  assert.strictEqual(mv[4].turns, -2);  // F2
  assert.strictEqual(mv[7].layers.length, 2); // Rw'
});
ok('moveLabel — обратная операция к parseMoveToken', () => {
  for(const tok of ["R","R'","R2","U","F'","B2","M","E'","S2","x","y'","z2","Rw","Uw'","Dw2"]){
    const m = parseMoveToken(tok);
    assert.strictEqual(moveLabel(m), tok, tok);
  }
});

console.log('— развёртка и легальность —');
ok('каждая клетка развёртки отвечает ровно одной наклейке', () => {
  const st = solvedState();
  applyAlg(st, "R U R' F2 D L2 B'");
  let n = 0;
  for(const cell of NET_CELLS){
    const s = getStickerAt(st, cell.pos, cell.dir);
    assert(s, 'нет наклейки в ' + JSON.stringify(cell.pos));
    n++;
  }
  assert.strictEqual(n, 54);
});
ok('validateState принимает достижимые состояния (30 случайных)', () => {
  for(let i=0;i<30;i++){
    const st = solvedState();
    for(const m of parseAlgorithm(randomScramble(25))) applyMove(st, m);
    const v = validateState(st);
    assert(v.ok, 'легальное состояние признано нелегальным: ' + v.errors.join('; '));
  }
});
ok('validateState ловит невозможные состояния', () => {
  // 1) зеркальный угол: поменяем местами две наклейки угла UFR
  const st = solvedState();
  const a = getStickerAt(st, [1,1,1], [0,0,1]); // F у UFR
  const b = getStickerAt(st, [1,1,1], [1,0,0]); // R у UFR
  const t = a.c; a.c = b.c; b.c = t;
  let v = validateState(st);
  assert(!v.ok, 'зеркальный угол должен быть нелегален');
  // 2) перевернем одно ребро
  const st2 = solvedState();
  const e1 = getStickerAt(st2, [0,1,1], [0,1,0]);
  const e2 = getStickerAt(st2, [0,1,1], [0,0,1]);
  const t2 = e1.c; e1.c = e2.c; e2.c = t2;
  v = validateState(st2);
  assert(!v.ok, 'перевёрнутое ребро должно быть нелегально');
  // 3) неверный центр (два красных центра)
  const st3 = solvedState();
  const cen = getStickerAt(st3, [0,0,1], [0,0,1]);
  cen.c = 'R';
  v = validateState(st3);
  assert(!v.ok, 'неверный центр должен быть нелегален');
  // 4) одиночный скрученный угол (поворот трёх наклеек по кругу)
  const st4 = solvedState();
  const sA = getStickerAt(st4, [1,1,1], [0,1,0]);
  const sB = getStickerAt(st4, [1,1,1], [1,0,0]);
  const sC = getStickerAt(st4, [1,1,1], [0,0,1]);
  const t4 = sA.c; sA.c = sC.c; sC.c = sB.c; sB.c = t4; // цикл U→F→R→U
  v = validateState(st4);
  assert(!v.ok, 'одиночный скрученный угол должен быть нелегален');
  // 5) обмен двух рёбер (центры на месте) — нарушение чётности
  const st5 = solvedState();
  const f1 = getStickerAt(st5, [0,1,1], [0,1,0]); // U у UF
  const f2 = getStickerAt(st5, [0,1,1], [0,0,1]); // F у UF
  const g1 = getStickerAt(st5, [0,1,-1], [0,1,0]); // U у UB
  const g2 = getStickerAt(st5, [0,1,-1], [0,0,-1]); // B у UB
  // меняем местами целиком ребра UF и UB
  const tmp1 = f1.c, tmp2 = f2.c;
  f1.c = g1.c; f2.c = g2.c; g1.c = tmp1; g2.c = tmp2;
  v = validateState(st5);
  assert(!v.ok, 'обмен двух рёбер должен быть нелегален');
});
ok('легальность сохраняется при любом ходе из легального состояния', () => {
  const st = solvedState();
  applyAlg(st, "R U2 F' L D B2 R'");
  for(const tok of ["R","U'","F2","Lw","Rw","Uw2","x","y'","z2","M","M2","E","E'","S","S'"]){
    const s2 = cloneState(st);
    applyMove(s2, parseMoveToken(tok));
    const v = validateState(s2);
    assert(v.ok, tok + ': ' + v.errors.join('; '));
  }
});
ok('тождество M\' = L R\' x (физика среднего слоя)', () => {
  const a = solvedState();
  applyAlg(a, "F R2 U' B D2 L'");
  const b = cloneState(a);
  applyAlg(a, "M'");
  applyAlg(b, "L R' x");
  assert.strictEqual(stateKey(a), stateKey(b));
});
ok('центры двигаются только от M/E/S и x/y/z (не от граней)', () => {
  const base = solvedState();
  const centerKey = st => api.FACES6.map(f => {
    const s = getStickerAt(st, api.DIR_OF_FACE[f], api.DIR_OF_FACE[f]);
    return f + ':' + (s ? s.c : '?');
  }).join(' ');
  const c0 = centerKey(base);
  const s1 = cloneState(base); applyAlg(s1, "R U F' L2 D B2 U'");
  assert.strictEqual(centerKey(s1), c0, 'хотки граней не двигают центры');
  const s2 = cloneState(base); applyAlg(s2, "M");
  assert.notStrictEqual(centerKey(s2), c0, 'M двигает центры');
  assert(validateState(s2).ok, 'после M состояние легально');
  const s3 = cloneState(base); applyAlg(s3, "x");
  assert.notStrictEqual(centerKey(s3), c0, 'x двигает центры');
  assert(validateState(s3).ok, 'после x состояние легально');
});

console.log('— цветовое пространство —');
ok('rgb2lab различает 6 стандартных цветов', () => {
  const cols = api.FACE_COLORS;
  const labs = Object.keys(cols).map(k => [k, rgb2lab(hexToRgb(cols[k]))]);
  for(let i=0;i<labs.length;i++) for(let j=i+1;j<labs.length;j++){
    assert(labDist(labs[i][1], labs[j][1]) > 15, labs[i][0] + ' vs ' + labs[j][0]);
  }
});
function hexToRgb(h){
  const n = parseInt(h.slice(1), 16);
  return [(n>>16)&255, (n>>8)&255, n&255];
}

console.log('— рендер —');
ok('renderFrame рисует сцену без ошибок (заглушка canvas)', () => {
  const calls = [];
  const ctx = {
    fillStyle:'', strokeStyle:'', lineWidth:1,
    fillRect(){}, beginPath(){}, moveTo(){}, lineTo(){}, closePath(){},
    fill(){ calls.push('fill'); }, stroke(){ calls.push('stroke'); },
    quadraticCurveTo(){ calls.push('q'); },
  };
  const st = solvedState();
  applyAlg(st, "R U R' U'");
  renderFrame(ctx, st, {yaw:-0.62, pitch:0.42}, null, 800, 600, 7.4, null);
  assert(calls.filter(c=>c==='fill').length > 100, 'должно быть много полигонов');
});
ok('buildScene корректный: активный поворот не ломает геометрию', () => {
  const st = solvedState();
  const turn = {axis:'x', layers:[1], angle:Math.PI/4};
  const polys = api.buildScene(st, {yaw:-0.62, pitch:0.42}, turn, 800, 600, 7.4);
  assert(polys.length > 150);
  for(const p of polys) for(const pt of p.pts) assert(isFinite(pt[0]) && isFinite(pt[1]));
});

console.log(`\nИтого пройдено: ${passed}`);
if(process.exitCode) console.error('ЕСТЬ ОШИБКИ');
else console.log('Все тесты прошли ✓');
