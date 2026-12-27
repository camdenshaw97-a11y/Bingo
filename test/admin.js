'use strict';
/* The admin panel, pausing, the captain's settings and the recap, over real connections. Part of `npm test`. */
process.env.ADMIN_PIN = '2468';
const assert = require('assert');
const WebSocket = require('ws');
const { server, rooms, packRoom, restoreRoom, pushAll } = require('../server');
let checks = 0;
const ok = (v, what) => { checks++; assert.ok(v, what); };
const wait = ms => new Promise(r => setTimeout(r, ms));
function client(port, first) {
  return new Promise(res => {
    const ws = new WebSocket('ws://localhost:' + port + '/ws'), c = { ws, all: [], s: null, last: t => c.all.filter(m => m.t === t).pop() };
    c.send = async m => { ws.send(JSON.stringify(m)); await wait(40); };
    ws.on('message', d => { const m = JSON.parse(d); c.all.push(m); if (m.t === 'state') c.s = m.s; });
    ws.on('open', async () => { await c.send(first); res(c); });
  });
}
(async () => {
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const tv = await client(port, { t: 'create' }), code = tv.last('created').code, room = rooms.get(code);
  const a = await client(port, { t: 'join', code, name: 'ANN' }), b = await client(port, { t: 'join', code, name: 'BOB' }), c = await client(port, { t: 'join', code, name: 'CAT' });
  const id = x => x.s.me.id, todo = () => c.s.adm.controls.map(x => x.a), act = x => c.send({ t: 'a_do', a: x });

  // the lobby: the captain's phone sets up the night, nobody else's does
  await b.send({ t: 'h', a: 'settings', settings: { cards: 3 } }); ok(room.settings.cards === 1, 'only the captain sets the night');
  await a.send({ t: 'h', a: 'settings', settings: { rounds: ['x', 'line'], pace: 6 } }); ok(tv.s.settings.rounds.join() === 'x,line' && tv.s.settings.cards === 1, 'the captain can, one thing at a time');
  await a.send({ t: 'h', a: 'addBot' }); const bot = a.s.players.find(p => p.bot); ok(bot, 'and add a bot');
  await a.send({ t: 'h', a: 'botLevel', id: bot.id, level: 5 }); ok(a.s.players.find(p => p.bot).level === 5, 'and set how good it is');
  await a.send({ t: 'h', a: 'removeBot', id: bot.id }); ok(!a.s.players.some(p => p.bot), 'and send it home');

  // locked until the PIN is right
  await b.send({ t: 'a_kick', id: id(a) }); ok(room.players.has(id(a)) && !b.s.adm.on, 'no PIN, no powers');
  await c.send({ t: 'adminPin', pin: '1111' }); ok(c.last('adminNo') && !c.s.adm.on, 'wrong PIN');
  await c.send({ t: 'adminPin', pin: '2468' }); ok(c.last('adminOk') && c.s.adm.on, 'the right PIN unlocks');
  ok(!JSON.stringify(tv.s).includes('2468') && !('adm' in tv.s) && !b.s.adm.on, 'and nobody else');
  await c.send({ t: 'a_host', id: id(b) }); ok(b.s.me.isCaptain && !a.s.me.isCaptain, 'hand the captaincy over');

  // pausing an intro: its clock stands still, and picks up where it was
  await act('start'); const g = room.game; ok(g && c.s.phase === 'intro' && todo().includes('skip'), 'start');
  await a.send({ t: 'pause', on: true }); ok(!a.s.paused, 'players can’t pause');
  await b.send({ t: 'pause', on: true }); const left = g.clock.at - g.pausedAt, time = a.s.game.elapsed;
  ok(a.s.paused && tv.s.paused && !room.timer, 'the captain can');
  await wait(250); await a.send({ t: 'chat', to: id(b), text: 'brb' }); ok(Math.abs(a.s.game.elapsed - time) < 2, 'time holds');
  { // a paused game comes back paused
    const blob = packRoom(room), token = room.adminToken; rooms.delete(code);
    const back = restoreRoom(blob, code, token, 0); ok(back && back.game.paused && !back.timer && back.players.get(id(c)).admin && back.leader === id(b), 'a restart keeps it paused');
    ok(back.game.clock.at - back.game.pausedAt === left, 'with the same time left');
    clearTimeout(back.tidyTimer); rooms.set(code, room);
  }
  await b.send({ t: 'pause', on: false }); ok(!a.s.paused && room.timer && Math.abs(g.clock.at - Date.now() - left) < 200 && a.s.game.elapsed < time + 200, 'and it picks up where it was');

  // the caller: next ball, pace, by hand
  await act('skip'); ok(g.phase === 'play' && g.clock, 'skip the intro');
  await act('next'); ok(g.called.length === 1, 'call a ball');
  await act('slower'); ok(g.pace === 8 && room.settings.pace === 8 && g.clock.len === 8000, 'slow the caller down');
  await act('faster'); await act('faster'); await act('faster'); ok(g.pace === 4 && !todo().includes('faster'), 'or speed it up, to a point');
  await act('manual'); ok(g.pace === 0 && !g.clock && todo().includes('auto'), 'or call by hand');
  await b.send({ t: 'h', a: 'pace', v: 12 }); ok(g.pace === 12, 'the captain can set the pace too');
  await a.send({ t: 'h', a: 'pace', v: 4 }); ok(g.pace === 12, 'players can’t');
  await b.send({ t: 'pause', on: true }); ok(g.paused && !g.clock, 'pause between balls');
  await act('next'); ok(g.called.length === 2 && g.paused, 'a ball by hand while paused');

  // somebody has it and hasn't noticed: an admin can shout for them, and a shout ends the break
  const me = g.players[id(a)];
  for (const n of me.cards[0]) if (n && !g.calledSet[n]) { g.called.push(n); g.calledSet[n] = true; g.bag = g.bag.filter(x => x !== n); }
  ok(!todo().some(x => x === 'shout:' + id(a)), 'an undaubed card is not a bingo');
  me.daubs[0].fill(true); pushAll(room); await wait(40);
  ok(todo().includes('shout:' + id(a)), 'a daubed one is');
  await act('shout:' + id(a)); ok(g.phase === 'claim' && g.claim.pids[0] === id(a) && !g.paused && room.timer, 'shout it for them');
  await b.send({ t: 'pause', on: true }); ok(g.paused && !room.timer && g.clock, 'pause while a card is checked');
  await act('skip'); ok(g.phase === 'roundOver' && !g.paused && me.points === 2, 'skipping carries on');
  await c.send({ t: 'a_score', id: id(b), d: 1 }); await c.send({ t: 'a_score', id: id(b), d: 5 }); ok(g.players[id(b)].points === 1, 'fix a score');
  ok(tv.s.game.trail === null, 'the recap waits for the end');

  // names, kicking, blocking
  await c.send({ t: 'a_rename', id: id(b), name: 'ann' }); ok(c.last('adminSay'), 'no two alike');
  await c.send({ t: 'a_rename', id: id(b), name: 'bobby' }); ok(b.s.me.name === 'BOBBY', 'rename');
  await act('skip'); ok(g.phase === 'intro' && g.ri === 1, 'next round');
  await act('skip'); await act('next'); const key = b.last('joined').token;
  await c.send({ t: 'a_kick', id: id(b), block: true }); ok(b.last('left').kicked && g.players[id(b)].left, 'kick');
  const b2 = await client(port, { t: 'rejoin', code, token: key }); ok(b2.last('error') && !b2.s, 'the old key is dead');
  await b2.send({ t: 'join', code, name: 'Bobby' }); ok(b2.last('error').msg.includes('can’t join') && !b2.s, 'and the name is blocked');
  await c.send({ t: 'a_unblock', name: 'bobby' }); await b2.send({ t: 'join', code, name: 'Bobby' }); ok(b2.s && b2.s.me.playing, 'until it isn’t');

  // the end, and the recap
  await act('next'); await act('endRound'); ok(g.phase === 'roundOver' && !g.round.winners.length, 'end a round nobody won');
  await act('finish'); ok(g.phase === 'gameOver', 'finish the night');
  const t = tv.s.game.trail; ok(t.length === 2 && t[0].pattern === 'x' && t[0].winners[0] === id(a), 'the recap has every round');
  ok(t[0].by[id(a)][0] === 8 && t[1].by[id(a)].length === 3, 'and every ball, from the deal');
  ok(t[1].by[id(b2)].length === 3 && t[1].by[id(b2)][2] !== null, 'someone who came back is in it');
  await b2.send({ t: 'a_do', a: 'end' }); ok(room.game, 'still no PIN, no powers');
  await act('end'); ok(!room.game && c.s.phase === 'lobby', 'back to the lobby');
  await c.send({ t: 'adminOff' }); ok(!c.s.adm.on, 'lock it again');
  console.log(checks + ' admin checks passed');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
