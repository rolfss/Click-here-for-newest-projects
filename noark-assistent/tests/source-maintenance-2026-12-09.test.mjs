import test from 'node:test';
import assert from 'node:assert/strict';
import { answerQuestion, searchRecords, getSource, normalize } from '../engine.mjs';
import { retrieveConversation } from '../rag-shared.mjs';
import { buildPayload } from '../../noark-api/worker.mjs';
import { prepareBonsaiRequest, BONSAI_PROTOCOL_REVISION, BONSAI_CORPUS_VERSION } from '../../noark-api/bonsai-protocol.mjs';

function clauses(text, ...patterns) {
  for (const pattern of patterns) assert.match(normalize(text), pattern);
}

const scenarios = [
  {
    id: 'section-5-trace',
    question: 'Hva skal endringsloggen etter § 5 vise, og må historikken kunne eksporteres?',
    scope: /endringssporing.*dokumentasjon som skal forvaltes som arkiv/,
    summary(text) {
      clauses(text, /hva som ble endret nar og av hvem eller hvilket system/,
        /historikken skal beskyttes.*kunne eksporteres/);
    },
    detail(text) {
      clauses(text, /endringshistorikk selv er dokumentasjon/,
        /samlet historikk.*apent og standardisert format er anbefalinger ikke selvstendige krav/);
    },
  },
  {
    id: 'section-5-export',
    question: 'Hvilke krav og anbefalinger gjelder for kontrollert eksport etter § 5?',
    scope: /eksport av dokumentasjon som skal forvaltes som arkiv/,
    summary(text) {
      clauses(text, /eksport skal kunne avgrenses.*maskinlesbar/,
        /allment tilgjengelig eller dokumentert format/,
        /nodvendige metadata og sammenhenger/, /skal kunne etterkontrolleres/);
    },
    detail(text) {
      clauses(text, /hva som ble eksportert nar og av hvem/,
        /fullstendig og uendret fra kildesystemet/,
        /apent format nar egnet eksport uten leverandorhjelp og sjekksummer er anbefalinger ikke selvstendige/,
        /saerskilte avleveringskrav.*i tillegg/);
    },
  },
  {
    id: 'section-5-dispose',
    question: 'Hva krever § 5 om kassasjonshistorikk og beskyttelse av kassasjonsloggen?',
    scope: /dokumentasjon som lovlig kan kasseres/,
    summary(text) {
      clauses(text, /identifiseres og vises samlet for sletting/,
        /registreres med hva nar og hvem eller hva/,
        /kassasjonshistorikken skal beskyttes og kunne eksporteres/);
    },
    detail(text) {
      clauses(text, /systemfunksjonen gir ingen kassasjonstillatelse/,
        /oppbevaringsbehov.*for irreversibel sletting.*rettstvist eller gransking/,
        /registrere oppbevaringstid og fastsette den automatisk etter organets regler er anbefalinger/);
    },
  },
  {
    id: 'section-5-retrieve',
    question: 'Må gjenfinning etter § 5 kreve særskilt teknisk kompetanse?',
    scope: /gjenfinning og lovhjemlet innsyn.*dokumentasjon som forvaltes som arkiv/,
    summary(text) {
      clauses(text, /ordinaere funksjoner uten saerskilt teknisk kompetanse/,
        /egne behov og lovhjemlet innsyn/,
        /tilgjengelig etter flytting til nytt system/);
    },
    detail(text) {
      clauses(text, /kombinerbare sokekriterier avgrensede uttak og selvbetjent innsyn nar egnet er anbefalinger ikke selvstendige/,
        /opphever ikke innsynsbegrensninger eller taushetsplikt/);
    },
  },
  {
    id: 'section-5-system-whole',
    question: 'Kan § 5 oppfylles gjennom samspill mellom flere systemer?',
    scope: /systemer og integrasjoner.*dokumentasjon som skal forvaltes som arkiv/,
    summary(text) {
      clauses(text, /ett system eller i et dokumentert samspill mellom flere losninger/,
        /organet ma kunne vise at helheten oppfyller kravene gjennom dokumentasjonens levetid/);
    },
    detail(text) {
      clauses(text, /forklarer eksisterende krav.*saerskilte anbefalinger/,
        /ikke en ferdig kravspesifikasjon/, /arkivfaglige og tekniske miljoer/);
    },
  },
  {
    id: 'section-5-review-timing',
    sourceId: 'na-system-review-timing',
    question: 'Når bør vi vurdere § 5 ved KI, automatisering eller leverandøroppdatering?',
    scope: /rad om nar systemers arkivfunksjoner bor vurderes/,
    summary(text) {
      clauses(text, /nasjonalarkivet anbefaler/,
        /nye systemer.*eksisterende systemer videreutvikling og felles oppgavelosning/,
        /sma endringer kan pavirke dokumentasjonen/);
    },
    detail(text) {
      clauses(text, /integrasjoner ki automatisering.*leverandoroppdateringer/,
        /metadata sporbarhet bevaring sletting og tilgang/,
        /felles losninger ogsa ansvarsfordelingen/,
        /ledelse dokumentasjonsforvaltere og tekniske miljoer/,
        /ingen fast kontrollfrist/);
    },
  },
];

function provenance(record, scenario) {
  const source = getSource(scenario.sourceId ?? 'na-system-requirements');
  const timing = source.id === 'na-system-review-timing';
  assert.equal(source.url, timing
    ? 'https://www.nasjonalarkivet.no/veiledere/nar-bor-dere-vurdere-om-systemene-oppfyller-kravene-i-arkivforskriften-%C2%A7-5/'
    : 'https://www.nasjonalarkivet.no/veiledere/veiledning-til-arkivforskriftens-%C2%A7-5-krav-til-informasjonssystemer/');
  assert.equal(source.published, timing ? '08.12.2026' : '07.12.2026');
  assert.equal(source.updated, '08.12.2026');
  assert.equal(source.verifiedAt, '2026-12-09', 'Checking a source must not replace its publication or revision date');
  assert.equal(record.verifiedAt, '2026-12-09');
  assert.equal(source.type, 'Offisiell veiledning');
  assert.equal(source.status, 'current-guidance');
  clauses(record.recordScope ?? record.scope, /organer underlagt arkivlova/, scenario.scope);
  return source;
}

function modelRecords(provider, question) {
  // Ordinary retrieval and production limits: never force a target record into a prompt.
  const candidates = retrieveConversation(question, []);
  assert.ok(candidates.length > 0 && candidates.length <= 12);
  if (provider === 'Luna') {
    return JSON.parse(buildPayload(question, [], candidates).body.input[0].content).source_records;
  }
  const request = prepareBonsaiRequest({ question, history: [],
    recordIds: candidates.map(({ record }) => record.id),
    protocolRevision: BONSAI_PROTOCOL_REVISION, corpusVersion: BONSAI_CORPUS_VERSION });
  assert.ok(request.recordIds.length <= 6);
  return JSON.parse(request.body.messages[1].content).source_records;
}

for (const scenario of scenarios) {
  test(`local retrieval and visible answer: ${scenario.id}`, () => {
    const hits = searchRecords(scenario.question, { limit: 4 });
    const hit = hits.find(({ record }) => record.id === scenario.id);
    assert.ok(hit, `${scenario.id} must be in the first four results; got ${hits.map(({ record }) => record.id).join(', ')}`);
    const source = provenance(hit.record, scenario);
    assert.equal(hit.record.source, source.id);
    assert.equal(hit.url, source.url);
    const answer = answerQuestion(scenario.question);
    assert.equal(answer.status, 'ok');
    const visible = normalize(answer.lead) === normalize(hit.record.summary)
      ? answer.lead : answer.points.find(({ recordId }) => recordId === scenario.id)?.text;
    assert.ok(visible, `${scenario.id} must appear in the visible lead or points`);
    scenario.summary(visible);
    const card = answer.results.find(({ record }) => record.id === scenario.id);
    assert.ok(card);
    scenario.detail(card.record.detail);
  });

  for (const provider of ['Luna', 'Bonsai']) {
    test(`${provider} preserves requirements, advice and scope: ${scenario.id}`, () => {
      const record = modelRecords(provider, scenario.question).find(({ id }) => id === scenario.id);
      assert.ok(record, `${provider}: ${scenario.id} must survive model-input serialization`);
      const source = provenance(record, scenario);
      assert.equal(record.publisher, source.publisher);
      assert.equal(record.sourceTitle, source.title);
      assert.equal(record.sourceType, 'Offisiell veiledning');
      assert.equal(record.sourceStatus, 'current-guidance');
      scenario.summary(record.summary);
      scenario.detail(record.detail);
    });
  }
}
