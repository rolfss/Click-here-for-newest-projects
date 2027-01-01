import test from 'node:test';
import assert from 'node:assert/strict';
import { answerQuestion, getSource } from '../engine.mjs';
import { retrieveConversation } from '../rag-shared.mjs';
import { buildPayload } from '../../noark-api/worker.mjs';
import { prepareBonsaiRequest, BONSAI_PROTOCOL_REVISION, BONSAI_CORPUS_VERSION } from '../../noark-api/bonsai-protocol.mjs';

const scenarios = [
  {
    id: 'req-8-1-5', page: 32, type: 'M', requirement: '8.1–8.5',
    question: 'Kan arv av bevaringstid og kassasjonskode overstyres?',
    check({ summary, detail }) {
      assert.match(summary, /bevaringstid og kassasjonskode skal arves .*ned til dokumentbeskrivelse/i);
      assert.match(summary, /skal være mulig å overstyre arven/);
      assert.match(summary, /automatisk tildeling .*valgfritt/i);
      assert.match(detail, /8\.2.*kassasjonsdato.*8\.4.*varsling.*8\.5.*valgfrie/);
    },
  },
  {
    id: 'req-8-6-9', page: 33, type: 'O', requirement: '8.6–8.9',
    question: 'Skal dokumentfilen slettes ved kassasjon hvis en annen arkivenhet skal bevares?',
    check({ summary, detail }) {
      assert.match(summary, /lovlig kassasjon slettes dokumentobjektet/);
      assert.match(summary, /dokumentfilen skal også slettes, men må beholdes .*annen arkivenhet som skal bevares/i);
      assert.match(summary, /bare autoriserte brukere/i);
      assert.match(detail, /passert kassasjonsdato.*velge delmengder/);
      assert.match(detail, /overordnede arkivenheter skal som hovedregel bevares/);
      assert.match(detail, /dokumentbeskrivelsen skal ha metadata om utført kassasjon/i);
      assert.match(detail, /kassasjonsliste .*kassasjonsdato, vedtak og administrativ enhet/);
    },
  },
  {
    id: 'req-8-15-17', page: 35, type: 'O', requirement: '8.15–8.17',
    question: 'Kreves det egne XML-skjemaer for virksomhetsspesifikke metadata i et arkivuttrekk?',
    check({ summary, detail }) {
      assert.match(summary, /journalføringspliktig informasjon .*løpende og offentlig journal/);
      assert.match(summary, /virksomhetsspesifikke metadata krever egne XML-skjemaer/i);
      assert.match(summary, /skal følge XML Schema 1\.0/);
      assert.match(detail, /addml\.xml mot addml\.xsd/);
      assert.match(detail, /arkivstruktur\.xml.*endringslogg\.xml.*loependeJournal\.xml.*offentligJournal\.xml.*metadatakatalog\.xsd/);
      assert.match(detail, /katalogen DOKUMENT/);
    },
  },
];

for (const { question, id, page, type, requirement, check } of scenarios) {
  test(question, () => {
    const answer = answerQuestion(question);
    assert.equal(answer.status, 'ok');
    const { record, url } = answer.results[0];
    assert.equal(record.id, id);
    assert.equal(record.requirementType, type);
    assert.equal(record.requirement, requirement);
    const source = getSource(record.source);
    assert.equal(source.id, 'noark-v6');
    assert.equal(source.published, '24.09.2025');
    assert.equal(record.verifiedAt, '2027-01-01');
    assert.equal(url, source.url + '#page=' + page);
    assert.equal(answer.lead, record.summary);
    assert.equal(answer.leadCitation, 1);
    check(record);
  });

  test('Luna og Bonsai får hele kravet etter vanlig søk på ' + requirement, () => {
    const hits = retrieveConversation(question, []);
    const luna = buildPayload(question, [], hits);
    const bonsai = prepareBonsaiRequest({
      question, history: [], recordIds: hits.map(({ record }) => record.id),
      protocolRevision: BONSAI_PROTOCOL_REVISION, corpusVersion: BONSAI_CORPUS_VERSION,
    });
    for (const content of [luna.body.input[0].content, bonsai.body.messages[1].content]) {
      const record = JSON.parse(content).source_records.find(r => r.id === id);
      assert.ok(record);
      assert.equal(record.sourceType, 'Standard');
      assert.equal(record.requirement, requirement);
      assert.equal(record.verifiedAt, '2027-01-01');
      check(record);
    }
  });
}

test('Kravnummer leder til riktig gruppe og side i Noark 5 versjon 6.0', () => {
  for (const [number, expected] of [['8.3', scenarios[0]], ['8.8', scenarios[1]], ['8.16', scenarios[2]], ['8.17', scenarios[2]]]) {
    const answer = answerQuestion('Hva krever krav ' + number + '?');
    assert.equal(answer.results[0].record.id, expected.id);
    assert.equal(answer.lead, answer.results[0].record.summary);
  }
});

test('XML Schema-versjon og Noark-versjon besvares hver for seg', () => {
  const schema = answerQuestion('Hvilken versjon av XML Schema krever Noark 5?');
  assert.match(schema.lead, /XML Schema 1\.0/);
  assert.equal(schema.results[schema.leadCitation - 1].record.id, 'req-8-15-17');
  const standard = answerQuestion('Hvilken versjon av Noark 5 er gjeldende?');
  assert.match(standard.lead, /Noark 5 versjon 6\.0/);
  assert.equal(standard.results[standard.leadCitation - 1].record.id, 'n6-version');
});

test('Spørsmål om ulike typer uttrekk beholder den generelle forklaringen', () => {
  const answer = answerQuestion('Hva er forskjellen på migreringsuttrekk og arkivuttrekk?');
  assert.match(answer.lead, /arkivuttrekk.*migreringsuttrekk/i);
  assert.equal(answer.results[answer.leadCitation - 1].record.id, 'n6-migration-extract');
});
