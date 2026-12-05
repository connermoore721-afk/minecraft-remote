'use strict';
// Parse raw vanilla server log lines into structured events.
// Example line: "[12:34:56] [Server thread/INFO]: <manchegos> hello world"

// Strip the "[time] [thread/LEVEL]: " prefix. Returns the message portion.
function stripPrefix(line) {
  const m = line.match(/\]:\s(.*)$/);
  return m ? m[1] : line;
}

const RE_CHAT = /^<([A-Za-z0-9_]{1,16})>\s(.*)$/;
const RE_JOIN = /^([A-Za-z0-9_]{1,16}) joined the game$/;
const RE_LEAVE = /^([A-Za-z0-9_]{1,16}) left the game$/;
const RE_ADVANCE = /^([A-Za-z0-9_]{1,16}) has made the advancement/;
const RE_SERVER_READY = /Done \([0-9.]+s\)! For help/;

// Common death messages start with a player name followed by a verb.
const DEATH_VERBS = [
  'was', 'drowned', 'experienced', 'blew up', 'hit the ground', 'fell',
  'went up in flames', 'burned', 'tried to swim in lava', 'suffocated',
  'starved', 'died', 'withered away', 'was slain', 'was shot', 'was blown up',
  'was killed', 'froze', 'discovered the floor was lava', 'walked into fire',
];

function parseLine(raw) {
  const line = String(raw).replace(/\r?\n$/, '');
  const msg = stripPrefix(line);

  if (RE_SERVER_READY.test(line)) return { kind: 'ready', text: 'Server is ready', raw: line };

  let m;
  if ((m = msg.match(RE_CHAT))) return { kind: 'chat', player: m[1], text: m[2], raw: line };
  if ((m = msg.match(RE_JOIN))) return { kind: 'join', player: m[1], text: `${m[1]} joined`, raw: line };
  if ((m = msg.match(RE_LEAVE))) return { kind: 'leave', player: m[1], text: `${m[1]} left`, raw: line };
  if ((m = msg.match(RE_ADVANCE))) return { kind: 'advancement', player: m[1], text: msg, raw: line };

  const first = msg.split(' ')[0];
  if (/^[A-Za-z0-9_]{1,16}$/.test(first)) {
    const rest = msg.slice(first.length + 1);
    if (DEATH_VERBS.some((v) => rest.startsWith(v))) {
      return { kind: 'death', player: first, text: msg, raw: line };
    }
  }
  return { kind: 'log', text: msg, raw: line };
}

module.exports = { parseLine, stripPrefix };
