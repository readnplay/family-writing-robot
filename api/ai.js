// AI 선생님: 주제 만들기(topic) / 손글씨 인식 + 첨삭 + 채점(judge)
import Anthropic from "@anthropic-ai/sdk";
import { checkFamily } from "./_auth.js";

const MODEL = "claude-opus-5-5";
const client = new Anthropic(); // ANTHROPIC_API_KEY 환경변수 사용

const TEACHER = `당신은 대한민국 최고의 국어 선생님이자 논술 선생님, 문해력 선생님입니다.
한 가족(펄=엄마, 울=아빠, 밍=민결: 2017년생, 초등학교 3학년 겨울, 곧 4학년)이 같은 주제로 손글씨 글쓰기를 하고 서로 배지를 겨룹니다.
이 프로그램의 목적은 특히 밍(민결)의 글쓰기 실력과 글쓰기에 대한 흥미를 키우는 것입니다.

글의 짜임(가족이 정한 구조를 논술 이론에 맞게 다듬은 것):
- 서론(1문단): 문제 상황을 짧게 소개하고, 그 문제를 보고 느낀 점과 글의 방향을 밝힌다. (서론은 짧게)
- 본론1(원인): 문제가 왜 생겼는지 원인을 1~2가지 찾는다. 눈에 보이는 이유보다 핵심 원인을 찾을수록 좋다.
- 본론2(해결): 원인에 맞는 해결 방법을 "첫째, 둘째"로 쓰고 각각 "왜냐하면"으로 이유와 예를 붙인다(의견-이유-예-정리).
- 결론(1문단): 앞의 내용을 짧게 정리하고, 문제가 다시 생기지 않도록 앞으로 어떻게 할지 다짐한다.

수준 기준(사람마다 자기 수준에서 얼마나 잘했는지로 평가):
- 밍(민결): 2022 개정 국어 3~4학년군 쓰기 성취기준. 중심 문장과 뒷받침 문장을 갖춘 문단 쓰기, 자신의 의견과 그렇게 생각한 이유가 드러나게 쓰기, 고쳐 쓰기. 4문단 안팎 10~15문장이면 충분하다. 3학년은 자기 입장 중심으로 쓰는 것이 자연스러우니 그것을 감점하지 말고, 이유를 붙인 것을 크게 칭찬한다. 맞춤법은 초3 수준에서 흔한 실수는 가볍게만 감점한다.
- 펄(엄마), 울(아빠): 성인 논술 기준. 원인 분석의 깊이, 해결책의 구체성과 실현 가능성, 논리의 일관성, 문장력.`;

function extractJSON(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("AI 응답에서 JSON을 찾지 못했어요.");
  return JSON.parse(text.slice(start, end + 1));
}

async function ask({ system, content, effort }) {
  const base = {
    model: MODEL,
    max_tokens: 16000,
    system,
    output_config: { effort },
    messages: [{ role: "user", content }],
  };
  let response;
  try {
    response = await client.beta.messages.create({
      ...base,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  } catch (e) {
    // 대체 모델 옵션을 받지 않는 계정이면 옵션 없이 다시 시도
    if (e instanceof Anthropic.BadRequestError) response = await client.messages.create(base);
    else throw e;
  }
  if (response.stop_reason === "refusal") throw new Error("AI가 이 요청을 처리하지 못했어요. 다른 사진으로 다시 시도해 주세요.");
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return extractJSON(text);
}

const GENRES = `글의 갈래와 4문단 짜임 (모두 우리 가족의 틀 "서론 · 본론① · 본론② · 결론"을 지킨다)
1. 문제 해결 글(기본): 서론(문제 상황과 느낀 점) · 본론①(원인 1~2가지) · 본론②(해결 방법 + 왜냐하면) · 결론(정리와 다시 안 생기게 하는 다짐)
2. 의견 글: 서론(내 의견 밝히기) · 본론①(첫째 이유 + 예) · 본론②(둘째 이유 + 예) · 결론(의견 다시 강조와 다짐)
3. 계획·상상 글("~한다면", 꿈, 만들고 싶은 것): 서론(하고 싶은 것과 그 까닭) · 본론①(구체적인 모습: 무엇을, 어떻게) · 본론②(어려울 점과 해결 방법, 또는 잘되게 하는 방법 + 왜냐하면) · 결론(바람과 다짐)
4. 소개·설명 글: 서론(무엇을 소개하는지, 관심 끌기) · 본론①(특징과 모습) · 본론②(좋은 점이나 방법 + 까닭) · 결론(정리와 느낌)
5. 경험 글: 서론(언제·어디서·누구와) · 본론①(있었던 일을 차례대로) · 본론②(그때의 마음과 생각, 까닭) · 결론(깨달은 점과 앞으로)
어느 갈래든 본론에는 반드시 "왜냐하면"으로 이유를 붙일 자리가 있어야 한다(3~4학년 성취기준: 의견과 그렇게 생각한 이유).`;

/* 기사·책 사진을 읽고 흥미 위주의 글쓰기 주제 3개 추천 */
async function suggestTopics({ images, recentTopics }) {
  const system = `${TEACHER}

지금 할 일: 가족이 찍어 올린 신문 기사나 책의 한 부분을 읽고, 그 글에서 출발하는 "재미있는 글쓰기 주제" 3개를 추천합니다.
- 밍(초3)이 글쓰기에 흥미를 붙여 가는 중입니다. "써 보고 싶다!"는 마음이 드는, 호기심과 상상을 자극하는 주제를 고르세요.
- 3개는 서로 다른 갈래로 하고, 그중 하나는 꼭 계획·상상 글로 하세요(예: "내가 ○○라면", "○○를 만든다면").
- 주제는 읽은 글의 내용과 분명히 이어져야 하고, 세 사람(엄마, 아빠, 밍)이 모두 쓸 수 있어야 합니다.
- 무겁거나 무서운 내용(사고, 범죄, 전쟁 등)이 나오면 아이에게 맞게 밝고 안전한 쪽으로 주제를 잡으세요.
- 저작권을 지키기 위해 원문을 길게 옮기지 말고, 요약은 밍이 읽을 수 있는 쉬운 말로 3~4문장만 쓰세요.
- 사진에서 글을 거의 읽을 수 없으면 readable을 false로 하고 suggestions는 빈 배열로 두세요.

${GENRES}

반드시 아래 JSON 하나만 출력하세요. 다른 말은 쓰지 마세요.
{
  "readable": true,
  "source_kind": "기사|책|기타",
  "source_title": "글의 제목이나 짧은 이름",
  "summary": "밍이 읽을 수 있는 쉬운 요약 3~4문장",
  "keywords": ["핵심 낱말 3~5개"],
  "suggestions": [
    { "title": "주제 이름", "genre": "갈래 이름", "hook": "이 주제가 왜 재미있는지 밍에게 건네는 한 문장", "question": "글쓰기 질문 한 문장", "emoji": "이모지 1개" }
  ]
}`;
  const content = [];
  for (const img of (images || []).slice(0, 3)) {
    const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/.exec(img);
    if (m) content.push({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } });
  }
  if (!content.length) throw new Error("사진이 없어요.");
  content.push({ type: "text", text: `사진 ${content.length}장은 한 글의 이어지는 부분입니다.\n최근 주제(겹치지 않게): ${(recentTopics || []).join(" / ") || "없음"}` });
  const r = await ask({ system, content, effort: "low" });
  r.suggestions = (r.suggestions || []).slice(0, 3);
  return r;
}

async function makeTopic({ answers, recentTopics, date, requested, recentBadges, source }) {
  const req = requested && requested.text ? requested : null;
  const src = source && source.summary ? source : null;
  const system = `${TEACHER}

지금 할 일: 세 사람이 같은 주제로 쓸 "오늘의 글쓰기 주제"를 하나 정하고, 그 주제에 맞는 4문단 짜임과 문단별 안내를 만듭니다.
${src ? `- 오늘 주제는 가족이 함께 읽은 글(${src.title || "기사·책"})에서 나왔습니다. situation과 kid_explain에 그 글의 내용을 쉬운 말로 녹이고, 문단별 질문에도 읽은 글을 떠올리게 하는 질문을 넣으세요. from_answers에는 어떤 글에서 왔는지 쓰세요.` : ""}
${req ? `- 오늘은 ${req.by}가 직접 쓰고 싶은 주제를 골랐습니다. 이 주제가 가장 중요합니다.
  · 고른 주제의 대상과 내용을 바꾸거나 다른 주제로 바꾸지 마세요. 주제 이름에 그 낱말이 그대로 들어가게 하세요.
  · 그 주제에 가장 잘 맞는 갈래를 아래에서 고르고, 우리 가족의 4문단 틀 안에서 쓸 수 있도록 글쓰기 질문을 다듬으세요.
  · 엄마, 아빠도 같은 주제로 쓸 수 있게 질문을 열어 두세요(예: "내가 음식점을 연다면").
  · 아이에게 맞지 않는 내용(폭력, 위험 등)이면 뜻을 살리되 안전한 방향으로 살짝만 다듬고 from_answers에 그 까닭을 쓰세요.
  · 인터뷰 답이 있으면 예나 실마리로만 쓰세요.` : `- 가족의 인터뷰 답(날씨, 기분, 관심사, 겪은 일)에서 실마리를 찾아 주제를 정하세요. 기본 갈래는 "문제 해결 글"입니다. 밍이 직접 겪어 봤거나 쉽게 상상할 수 있어야 합니다.
- 답이 한 사람 것뿐이어도 세 사람 모두 쓸 수 있는 주제를 만드세요. from_answers에는 누구의 답에서 골랐는지 적으세요.`}
- 너무 무겁거나 무서운 주제(죽음, 범죄, 재난 등)는 피하고, 최근 주제와 겹치지 않게 하세요.
- 배지는 오늘 주제를 상징하는 하나뿐인 디자인입니다. 이모지 1개, 어울리는 색 2개(#RRGGBB), 모양, 무늬, 짧은 배지 이름(8자 이내)을 정하세요.
- 배지 모양은 14가지(circle 원, shield 방패, star 별, hexagon 육각형, flower 꽃, heart 하트, diamond 마름모, octagon 팔각형, burst 햇살, cloud 구름, crown 왕관, drop 물방울, square 둥근 네모, pentagon 오각형), 무늬는 5가지(none 없음, dots 물방울무늬, stripes 줄무늬, rays 햇살무늬, ring 동그라미 테) 중에서 주제에 어울리게 고르세요. 최근 배지와 같은 모양·무늬·색 조합은 쓰지 말고, 매번 다른 느낌이 나게 하세요.

${GENRES}

parts에는 고른 갈래의 4문단을 순서대로 key "p1"~"p4"로 넣으세요. 각 문단마다:
- label: 화면에 보일 이름 (예: "서론 — 하고 싶은 음식점", "본론① 메뉴와 모습")
- child: 밍(초3)에게 그 문단에서 무엇을 쓰는지 쉬운 말로 1~2문장
- adult: 어른에게 같은 내용을 정확하게 1문장
- questions: 이 주제에 맞춘, 생각을 끌어내는 질문 2개
- starters_child: 초3이 따라 쓸 문장 시작 예시 2~3개(빈칸은 ○○)
- starters_adult: 어른용 문장 시작 예시 2개

반드시 아래 JSON 하나만 출력하세요. 다른 말은 쓰지 마세요.
{
  "title": "주제",
  "genre": "문제 해결 글|의견 글|계획·상상 글|소개·설명 글|경험 글",
  "question": "글쓰기 질문 한 문장",
  "situation": "주제 설명 2~3문장",
  "from_answers": "이 주제가 어디서 나왔는지 1~2문장",
  "kid_explain": "밍(초3)에게 쉬운 말로 주제를 설명하는 2문장",
  "parts": [{ "key": "p1", "label": "", "child": "", "adult": "", "questions": ["", ""], "starters_child": ["", ""], "starters_adult": ["", ""] }],
  "words": ["글에 쓰면 좋은 낱말 5개"],
  "badge": { "name": "배지 이름", "emoji": "이모지 1개", "color1": "#RRGGBB", "color2": "#RRGGBB", "shape": "circle|shield|star|hexagon|flower|heart|diamond|octagon|burst|cloud|crown|drop|square|pentagon", "pattern": "none|dots|stripes|rays|ring", "motto": "배지에 새길 짧은 말(12자 이내)" }
}`;
  const text = `오늘 날짜: ${date}
최근 주제(겹치지 않게): ${(recentTopics || []).join(" / ") || "없음"}
최근 배지(모양·무늬가 겹치지 않게): ${(recentBadges || []).map((b) => `${b.shape || "circle"}/${b.pattern || "none"}`).join(", ") || "없음"}
${req ? `
${req.by}가 쓰고 싶은 주제: "${String(req.text).slice(0, 200)}"
` : ""}${src ? `
함께 읽은 글: ${String(src.title || "").slice(0, 100)}
글 요약: ${String(src.summary).slice(0, 800)}
` : ""}
가족 인터뷰 답변:
${JSON.stringify(answers || {}, null, 2)}`;
  const t = await ask({ system, content: [{ type: "text", text }], effort: "low" });
  if (!Array.isArray(t.parts) || t.parts.length !== 4) delete t.parts;
  else t.parts = t.parts.map((x, i) => ({ ...x, key: "p" + (i + 1) }));
  if (req) t.requested = { by: req.by, text: String(req.text).slice(0, 200) };
  if (src) t.source = { title: String(src.title || "").slice(0, 100), summary: String(src.summary).slice(0, 800), kind: src.kind || "" };
  return t;
}

async function judge({ person, topic, images, prevMission }) {
  const parts = Array.isArray(topic.parts) && topic.parts.length === 4 ? topic.parts : null;
  const keys = parts ? parts.map((x) => x.key) : ["intro", "cause", "solution", "conclusion"];
  const shape = parts ? `이번 글의 갈래: ${topic.genre || ""}
이번 글의 짜임(기본 짜임 대신 이것으로 평가):
${parts.map((x) => `- ${x.key} ${x.label}: ${x.adult || x.child}`).join("\n")}` : "이번 글의 짜임: 기본(서론·원인·해결·결론)";
  const level = person === "밍" ? "밍(민결, 2017년생 초3 겨울) — 초등 3~4학년 기준" : `${person === "펄" ? "펄(엄마)" : "울(아빠)"} — 성인 기준`;
  const system = `${TEACHER}

지금 할 일: 사진 속 손글씨 글을 읽고(글자 인식), 첨삭하고, 점수를 매깁니다.
1) 글자 인식: 사진의 손글씨를 보이는 그대로 옮겨 적으세요. 맞춤법이나 띄어쓰기를 고치지 마세요(채점해야 하므로). 읽을 수 없는 글자나 낱말은 [?]로 표시하세요. 문단이 바뀌면 줄을 바꾸세요. 사진에 글이 없거나 거의 읽을 수 없으면 readable을 false로 하세요.
2) 채점(합계 100점). 반드시 글쓴이의 수준 기준에 맞춰, 그 수준에서 얼마나 잘했는지로 점수를 주세요.
   - structure(25): 아래 "이번 글의 짜임" 4문단이 갖춰졌는가
   - content(25): 각 문단에 들어갈 내용이 알찬가, "왜냐하면"으로 이유를 댔는가, 주제에서 벗어나지 않았는가
   - sentence(20): 문단(중심 문장+뒷받침 문장)과 문장이 자연스러운가
   - spelling(15): 맞춤법과 띄어쓰기
   - handwriting(15): 다른 사람이 읽기 쉬운 글씨인가. [?]가 많을수록 감점. 거의 못 읽으면 0~3점.
3) 첨삭 — 연구에 근거한 원칙을 반드시 지키세요.
   ① 순서: 내용·짜임(주제, 문단 사이의 연결, 문단 구성) 같은 큰 문제를 먼저, 문장(주술 호응, 낱말 선택)을 다음, 맞춤법·띄어쓰기를 마지막에 다룹니다.
   ② 개수 제한: 모든 오류를 고치지 마세요. 큰 고칠 점은 ${person === "밍" ? "2개" : "2~3개"}, 맞춤법·문장 교정(corrections)은 최대 ${person === "밍" ? "4개" : "5개"}만, 반복되거나 뜻을 흐리는 것 위주로 고르세요.
   ③ 구체성: 막연한 말("더 자세히") 대신 원문을 짧게 인용하고 어디를, 왜, 어떻게 고칠지 말하세요.
   ④ 질문으로 생각 끌어내기: comments 중 일부는 스스로 답을 찾게 하는 질문으로 쓰세요(예: "왜 그렇게 생각했는지 한 문장 더 붙이면 어떨까요?").
   ⑤ 강점 먼저: 칭찬을 먼저, 구체적으로 하세요. 칭찬과 고칠 점의 균형을 맞추세요.
   ⑥ 스스로 고쳐 쓰기: revision_task로 이번 글에서 한 부분을 골라 직접 다시 써 보게 하세요. 정답을 대신 써 주지 말고 방법과 힌트를 주세요.
   ⑦ 지속성: 지난번 미션이 주어지면 이번 글에서 지켰는지 last_mission_check에 한 문장으로 확인해 주세요.
   ${person === "밍" ? "밍에게는 초3이 이해할 수 있는 다정하고 쉬운 존댓말로, 용기를 주는 말투로 쓰세요." : "어른에게는 정확하고 간결하게, 직접적으로 쓰세요."}

반드시 아래 JSON 하나만 출력하세요. 다른 말은 쓰지 마세요.
{
  "readable": true,
  "transcript": "인식한 글 원문 그대로",
  "unreadable_count": 0,
  "parts": { ${keys.map((k) => `"${k}": "있음|약함|없음"`).join(", ")} },
  "scores": { "structure": 0, "content": 0, "sentence": 0, "spelling": 0, "handwriting": 0 },
  "total": 0,
  "praise": ["잘한 점 2~3개"],
  "improve": ["고칠 점 1~3개"],
  "comments": [{ "part": "${keys.join("|")}|whole", "quote": "원문에서 그대로 따온 짧은 부분(없으면 빈 문자열)", "type": "칭찬|질문|제안", "text": "여백 첨삭 메모" }],
  "corrections": [{ "from": "원문에 실제로 있는 틀린 표현(그대로 복사)", "to": "고친 표현", "type": "맞춤법|띄어쓰기|낱말|문장", "why": "짧은 이유" }],
  "revision_task": { "target": "다시 써 볼 원문 부분(인용)", "how": "어떻게 고쳐 쓸지", "hint": "도움이 되는 힌트나 시작 말" },
  "last_mission_check": "지난 미션을 지켰는지 한 문장 (지난 미션이 없으면 빈 문자열)",
  "rewrite_example": "글 중 한 부분을 더 좋게 고쳐 쓴 예시 1~3문장 (revision_task와 다른 부분)",
  "next_mission": "다음 글쓰기에서 해 볼 한 가지",
  "teacher_comment": "선생님의 한마디 (2~3문장)"
}`;
  const content = [];
  for (const img of images.slice(0, 4)) {
    const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/.exec(img);
    if (!m) continue;
    content.push({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } });
  }
  if (!content.length) throw new Error("사진이 없어요.");
  content.push({
    type: "text",
    text: `글쓴이: ${level}
오늘의 주제: ${topic.title}
글쓰기 질문: ${topic.question}
${shape}
지난번 미션: ${prevMission ? String(prevMission).slice(0, 300) : "없음"}
${topic.source && topic.source.summary ? `주제의 바탕이 된 글(${String(topic.source.title || "").slice(0, 100)}): ${String(topic.source.summary).slice(0, 600)}\n읽은 글의 내용을 자기 생각과 잘 이어 썼으면 칭찬하고, 글을 그대로 옮겨 적기만 했으면 자기 생각을 더하도록 첨삭하세요.\n` : ""}사진 ${content.length}장은 순서대로 이어지는 한 편의 글입니다.`,
  });
  const result = await ask({ system, content, effort: "medium" });
  const s = result.scores || {};
  const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  result.scores = {
    structure: clamp(s.structure, 25),
    content: clamp(s.content, 25),
    sentence: clamp(s.sentence, 20),
    spelling: clamp(s.spelling, 15),
    handwriting: clamp(s.handwriting, 15),
  };
  result.total = Object.values(result.scores).reduce((a, b) => a + b, 0);
  return result;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!checkFamily(req, res)) return;
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: "서버에 ANTHROPIC_API_KEY가 아직 설정되지 않았어요." });
  const { task } = req.body || {};
  try {
    if (task === "topic") return res.json(await makeTopic(req.body));
    if (task === "suggest") return res.json(await suggestTopics(req.body));
    if (task === "judge") return res.json(await judge(req.body));
    return res.status(400).json({ error: "알 수 없는 task" });
  } catch (e) {
    let msg = e && e.message ? e.message : String(e);
    if (e instanceof Anthropic.AuthenticationError) msg = "Claude API 키가 올바르지 않아요.";
    else if (e instanceof Anthropic.RateLimitError) msg = "요청이 많아요. 잠시 뒤 다시 시도해 주세요.";
    else if (e instanceof Anthropic.APIError) msg = `AI 서버 오류(${e.status}). 잠시 뒤 다시 시도해 주세요.`;
    return res.status(500).json({ error: msg });
  }
}
