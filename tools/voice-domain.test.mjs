import assert from 'node:assert/strict';
import { parseVoiceCandidates, matchVoiceSkill, VOICE_LABEL } from '../battle/voice.js';
import { CLASS_SKILLS, TEN_SKILLS, skillCallLabel, skillNameLabel } from '../battle/skills.js';

const key = (text) => parseVoiceCandidates([text]).key;
const label = (text) => parseVoiceCandidates([text]).label;

// 영역전개: 첫 음절 '영'을 0번/결계로 오인하면 안 돼요.
for (const text of ['영역전개', '영역 전개', '영역전게', '영역 전개해줘', '영역전개합니다', '영력전개', '영억전개', '영역천개', '영역']) {
  assert.equal(key(text), 'domain', text);
  assert.match(label(text), /영역전개/, text);
}
// 후보가 섞여도 영역전개 우선 + 확인 표시
{
  const r = parseVoiceCandidates([{ text: '0번 전개', confidence: 0.9 }, { text: '영역전개', confidence: 0.4 }]);
  assert.equal(r.key, 'domain');
  assert.equal(r.confirm, true);
  assert.match(r.label, /확인/);
}
{
  const r = parseVoiceCandidates(['영 번', '영역전게']);
  assert.equal(r.key, 'domain');
}
// 결계: 표시명은 결계, 예전 0번 음성도 결계로 받아요.
for (const text of ['결계', '완전결계', '결계 쳐', '0번', '영번', '공번']) {
  assert.equal(key(text), 'barrier', text);
  assert.equal(label(text), '결계', text);
}
assert.equal(VOICE_LABEL.barrier, '결계');
assert.equal(skillCallLabel(TEN_SKILLS.find((s) => s.key === 'barrier')), '결계');
assert.equal(skillNameLabel(TEN_SKILLS.find((s) => s.key === 'barrier')), '결계');
// 번호 스킬과 에너지파
assert.equal(key('1번'), 'fire');
assert.equal(key('11번'), 'runebeam');
assert.equal(label('11번'), '11번 에너지파');
assert.equal(matchVoiceSkill('에너지파'), 'runebeam');
assert.equal(matchVoiceSkill('룬빔'), 'runebeam'); // 예전 이름도 받되 표시명은 에너지파
// 기본 스킬 쿨타임 3~4초 규칙
for (const skills of Object.values(CLASS_SKILLS)) {
  for (const sk of skills) assert.ok(sk.cd >= 3 && sk.cd <= 4, `${sk.key} cd ${sk.cd}`);
}
assert.equal(TEN_SKILLS.find((s) => s.key === 'runebeam').kr, '에너지파');
console.log('voice-domain tests passed');
// v70 선택/발동 분리
import { voiceIntent } from '../battle/voice.js';
assert.equal(voiceIntent('1번', 'fire'), 'fire');   // v75 번호 즉시 발동
assert.equal(voiceIntent('1번 스킬', 'fire'), 'fire');
assert.equal(voiceIntent('불꽃', 'fire'), 'fire');
assert.equal(voiceIntent('1번 선택', 'fire'), 'select');
assert.equal(voiceIntent('불꽃 스킬', 'fire'), 'fire');
assert.equal(voiceIntent('결계', 'barrier'), 'fire');
assert.equal(voiceIntent('대시', 'dash'), 'fire');
console.log('voice intent tests passed');
assert.equal(matchVoiceSkill('졸트라크'), 'zoltraak');   // v84
assert.equal(matchVoiceSkill('풀차지'), 'zoltraak');
console.log('zoltraak voice tests passed');
