import test from 'node:test';
import assert from 'node:assert/strict';
import { answerQuestion, getSource } from '../engine.mjs';
import { retrieveConversation } from '../rag-shared.mjs';
import { buildPayload } from '../../noark-api/worker.mjs';
import { prepareBonsaiRequest, BONSAI_PROTOCOL_REVISION, BONSAI_CORPUS_VERSION } from '../../noark-api/bonsai-protocol.mjs';

const question = 'Kan vi journalføre hele SMS-tråden i én journalpost?';
const id = 'journal-message-thread';

function checkConditions(record) {
  assert.match(record.summary, /hver melding .*for seg/i);
  assert.match(record.summary, /journalføringspliktige meldinger .*separat og fortløpende/i);
  assert.match(record.summary, /samlet journalpost .*ikke tilstrekkelig/);
  assert.match(record.detail, /ikke alle meldinger skal journalføres/i);
  assert.match(record.detail, /inngående og utgående .*§ 14 .*saksdokument .*§ 4.*saksbehandlet .*bekreftelse/);
  assert.match(record.detail, /metadata etter § 15 .*hver journalføringspliktig melding/);
  assert.match(record.detail, /skjermbilde .*erstatter ikke/);
  assert.match(record.detail, /tidligere regler .*videreført fra 2026/);
  assert.doesNotMatch(record.detail, /§ 10|avskrivingsmåte/);
}

test('Sivilombudets uttalelse har egen status og separate datoer for uttalelse, publisering og kontroll', () => {
  const hit = answerQuestion(question).results[0];
  const source = getSource(hit.record.source);
  assert.equal(source.id, 'som-2025-6149');
  assert.equal(hit.url, 'https://www.sivilombudet.no/uttalelser/arkivering-journalforing-og-behandling-av-krav-om-innsyn-i-en-sammenstilling/');
  assert.match(source.note, /11\.02\.2026/);
  assert.equal(source.published, '23.02.2026');
  assert.equal(source.updated, '23.02.2026');
  assert.equal(source.verifiedAt, '2026-12-29');
  assert.equal(hit.record.verifiedAt, source.verifiedAt);
  assert.match(hit.record.section, /2025\/6149, punkt 3\.1/);
});

for (const query of [
  question,
  'Må vi journalføre alle meldinger fra en chat?',
  'Kan et skjermbilde av en WhatsApp-samtale erstatte løpende journalføring av hver melding?',
]) {
  test(query, () => {
    const answer = answerQuestion(query);
    assert.equal(answer.status, 'ok');
    const first = answer.results[0].record;
    assert.equal(first.id, id);
    assert.equal(answer.lead, first.summary);
    checkConditions(first);
  });
}

test('Begge modellene får avgrensningen og kildetypen ved vanlig søk etter en SMS-tråd', () => {
  const candidates = retrieveConversation(question, []);
  const luna = buildPayload(question, [], candidates);
  const bonsai = prepareBonsaiRequest({
    question, history: [], recordIds: candidates.map(({ record }) => record.id),
    protocolRevision: BONSAI_PROTOCOL_REVISION, corpusVersion: BONSAI_CORPUS_VERSION,
  });
  for (const content of [luna.body.input[0].content, bonsai.body.messages[1].content]) {
    const record = JSON.parse(content).source_records.find(r => r.id === id);
    assert.ok(record);
    assert.equal(record.publisher, 'Sivilombudet');
    assert.equal(record.sourceType, 'Uttalelse fra Sivilombudet');
    assert.equal(record.sourceStatus, 'ombud-opinion');
    checkConditions(record);
  }
});

test('Spørsmål om offentlig tilgang til journalen beholder § 15 som hovedtreff', () => {
  const answer = answerQuestion('Må statlige organer legge journalen ut på eInnsyn etter § 15?');
  assert.equal(answer.results[0].record.id, 'rules-journal-access-limits');
});
