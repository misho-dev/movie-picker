const SHEETS = { MOVIES: 'Movies', SESSIONS: 'Sessions', PARTICIPANTS: 'Participants', VOTES: 'Votes' };

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const handlers = { createSession, getPool, vote, getStatus, resumeHost };
    if (!handlers[body.action]) throw new Error('Unknown action');
    const result = handlers[body.action](body);
    return json_({ ok: true, ...result });
  } catch (error) {
    return json_({ ok: false, error: error.message });
  }
}

function doGet() { return json_({ ok: true, service: 'Movie Picker API' }); }

function createSession({ people, origin }) {
  people = Number(people);
  if (!Number.isInteger(people) || people < 2 || people > 20) throw new Error('People must be between 2 and 20');
  const movies = rows_(SHEETS.MOVIES).filter(m => String(m.active).toLowerCase() !== 'false');
  if (!movies.length) throw new Error('The Movies sheet has no active movies');
  const sessionId = Utilities.getUuid(), hostToken = token_(), created = new Date().toISOString();
  const participants = Array.from({ length: people }, (_, i) => ({ token: token_(), person: i + 1 }));
  const order = shuffle_(movies.map(m => String(m.id))).join(',');
  locked_(() => {
    append_(SHEETS.SESSIONS, [sessionId, hostToken, people, order, created]);
    participants.forEach(p => append_(SHEETS.PARTICIPANTS, [p.token, sessionId, p.person, 0, '']));
  });
  const base = String(origin || '').replace(/[?#].*$/, '');
  return { session: sessionId, hostToken, links: participants.map(p => `${base}?p=${encodeURIComponent(p.token)}`) };
}

function resumeHost({ hostToken, origin }) {
  const session = requireSession_(hostToken);
  const participants = rows_(SHEETS.PARTICIPANTS).filter(p => p.sessionId === session.sessionId);
  const base = String(origin || '').replace(/[?#].*$/, '');
  return { session: session.sessionId, hostToken, links: participants.sort((a,b)=>Number(a.person)-Number(b.person)).map(p => `${base}?p=${encodeURIComponent(p.token)}`) };
}

function getPool({ participantToken }) {
  const participant = requireParticipant_(participantToken);
  const session = rows_(SHEETS.SESSIONS).find(s => s.sessionId === participant.sessionId);
  if (!session) throw new Error('Session not found');
  const byId = Object.fromEntries(rows_(SHEETS.MOVIES).map(m => [String(m.id), m]));
  const movies = session.movieOrder.split(',').map(id => byId[id]).filter(Boolean).map(movieDto_);
  return { person: Number(participant.person), voted: Number(participant.votedCount || 0), movies };
}

function vote({ participantToken, movieId, choice }) {
  if (!['unseen_yes','unseen_no','seen_yes','seen_no'].includes(choice)) throw new Error('Invalid choice');
  return locked_(() => {
    const participant = requireParticipant_(participantToken);
    if (participant.completedAt) throw new Error('Voting is already complete');
    const session = rows_(SHEETS.SESSIONS).find(s => s.sessionId === participant.sessionId);
    const order = session.movieOrder.split(','), expected = order[Number(participant.votedCount || 0)];
    if (String(movieId) !== expected) throw new Error('Movie is out of sequence; refresh the page');
    append_(SHEETS.VOTES, [participant.sessionId, participantToken, String(movieId), choice, new Date().toISOString()]);
    const next = Number(participant.votedCount || 0) + 1;
    const sheet = sheet_(SHEETS.PARTICIPANTS);
    sheet.getRange(participant._row, 4, 1, 2).setValues([[next, next >= order.length ? new Date().toISOString() : '']]);
    return { complete: next >= order.length };
  });
}

function getStatus({ hostToken }) {
  const session = requireSession_(hostToken);
  const participants = rows_(SHEETS.PARTICIPANTS).filter(p => p.sessionId === session.sessionId);
  const completed = participants.filter(p => p.completedAt).length;
  if (completed < Number(session.people)) return { people: Number(session.people), completed, complete: false, result: null };
  const yes = new Set(['unseen_yes', 'seen_yes']);
  const votes = rows_(SHEETS.VOTES).filter(v => v.sessionId === session.sessionId && yes.has(v.choice));
  const supporters = {};
  votes.forEach(v => {
    if (!supporters[v.movieId]) supporters[v.movieId] = new Set();
    supporters[v.movieId].add(v.participantToken);
  });
  const matches = Object.keys(supporters).filter(id => supporters[id].size === Number(session.people));
  const movies = rows_(SHEETS.MOVIES).filter(m => matches.includes(String(m.id)));
  movies.sort((a,b) => Number(b.imdbRating) - Number(a.imdbRating));
  return { people: Number(session.people), completed, complete: true, result: movies.length ? movieDto_(movies[0]) : null };
}

function setupSheets() {
  const definitions = {
    Movies: ['id','name','year','thumbnail','genres','imdbRating','active'],
    Sessions: ['sessionId','hostToken','people','movieOrder','createdAt'],
    Participants: ['participantToken','sessionId','person','votedCount','completedAt'],
    Votes: ['sessionId','participantToken','movieId','choice','createdAt']
  };
  Object.entries(definitions).forEach(([name, headers]) => {
    let sheet = SpreadsheetApp.getActive().getSheetByName(name);
    if (!sheet) sheet = SpreadsheetApp.getActive().insertSheet(name);
    if (sheet.getLastRow() === 0) sheet.appendRow(headers);
    sheet.setFrozenRows(1); sheet.getRange(1,1,1,headers.length).setFontWeight('bold');
  });
  const movies = sheet_(SHEETS.MOVIES);
  if (movies.getLastRow() === 1) {
    const samples = [
      ['tt0111161','The Shawshank Redemption',1994,'https://m.media-amazon.com/images/M/MV5BMDAyY2FhYjctNDc5OS00MDNlLThmMGQtY2ZmMzhhM2Q4YzQ1XkEyXkFqcGc@._V1_FMjpg_UX600_.jpg','Drama',9.3,true],
      ['tt0068646','The Godfather',1972,'https://m.media-amazon.com/images/M/MV5BMTBhYzI3NTItYTk0OC00Y2QxLThhYzctZGU3OTQwYzVkZDAxXkEyXkFqcGc@._V1_FMjpg_UX600_.jpg','Crime, Drama',9.2,true],
      ['tt0468569','The Dark Knight',2008,'https://m.media-amazon.com/images/M/MV5BMTMxNTMwODM0NF5BMl5BanBnXkFtZTcwODAyMTk2Mw@@._V1_FMjpg_UX600_.jpg','Action, Crime, Drama',9.0,true],
      ['tt1375666','Inception',2010,'https://m.media-amazon.com/images/M/MV5BMjAxMzY3NjcxNF5BMl5BanBnXkFtZTcwNTI5OTM0Mw@@._V1_FMjpg_UX600_.jpg','Action, Adventure, Sci-Fi',8.8,true],
      ['tt0133093','The Matrix',1999,'https://m.media-amazon.com/images/M/MV5BNzQzOTk3OTAtNDQ0MS00ZTVjLTg3NjItNzg4M2FiYzAxZTg0XkEyXkFqcGc@._V1_FMjpg_UX600_.jpg','Action, Sci-Fi',8.7,true]
    ];
    movies.getRange(2,1,samples.length,samples[0].length).setValues(samples);
  }
}

function movieDto_(m) { return { id:String(m.id), name:m.name, year:m.year, thumbnail:m.thumbnail, genres:m.genres, imdbRating:m.imdbRating }; }
function requireSession_(token) { const row=rows_(SHEETS.SESSIONS).find(s=>s.hostToken===token); if(!row) throw new Error('Organizer link is invalid'); return row; }
function requireParticipant_(token) { const row=rows_(SHEETS.PARTICIPANTS).find(p=>p.participantToken===token); if(!row) throw new Error('Participant link is invalid'); return row; }
function sheet_(name) { const s=SpreadsheetApp.getActive().getSheetByName(name); if(!s) throw new Error(`Missing ${name} sheet; run setupSheets()`); return s; }
function append_(name, values) { sheet_(name).appendRow(values); }
function rows_(name) { const values=sheet_(name).getDataRange().getValues(); if(values.length<2)return[]; const headers=values[0]; return values.slice(1).map((r,i)=>Object.fromEntries(headers.map((h,j)=>[h,r[j]]))).map((r,i)=>({...r,_row:i+2})); }
function token_() { return Utilities.getUuid().replace(/-/g,'') + Utilities.getUuid().replace(/-/g,''); }
function shuffle_(a) { for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; }
function locked_(fn) { const lock=LockService.getScriptLock(); lock.waitLock(10000); try{return fn();}finally{lock.releaseLock();} }
function json_(value) { return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON); }
