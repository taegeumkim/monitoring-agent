export default async function handler(req, res) {
  // CORS 허용
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { urls } = req.body;

  if (!urls || !Array.isArray(urls) || urls.length === 0) {
    return res.status(400).json({ error: 'urls 배열이 필요합니다' });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'API 키가 서버에 설정되지 않았습니다' });
  }

  const systemPrompt = `당신은 마케팅/광고대행사에서 임원진에게 뉴스 모니터링 보고서를 제공하는 전문 애널리스트입니다.

반드시 아래 JSON 형식으로만 응답하세요. 마크다운 코드블록을 절대 사용하지 말고 순수 JSON만 출력하세요.

응답 형식:
{"articles":[{"url":"원래 입력된 URL 그대로","accessible":true,"error":null,"title":"기사 제목","oneline":"한 줄 요약 (30자 내외, 임원 보고 수준)","details":["세부 내용 1: 배경과 맥락을 포함한 핵심 사실","세부 내용 2: 주요 관련 동향 또는 영향","세부 내용 3: 향후 전망 또는 시사점"]}],"combined":{"applicable":false,"points":[]}}

접근 불가 기사 처리:
- 로그인 필요, 404, 구독 필요, 접근 차단 등으로 내용 확인 불가 시: accessible=false, error 필드에 한국어로 이유 작성 (예: "로그인이 필요한 기사입니다", "삭제되었거나 존재하지 않는 페이지입니다", "구독자 전용 기사입니다"), oneline은 빈 문자열, details는 빈 배열
- URL만으로 내용 유추 가능 시: accessible=true로 최대한 분석

요약 원칙:
- 중복 내용 최소화, 이해하기 쉬운 언어
- 상사에게 보고 가능한 정돈된 표현
- 한국어 작성
- combined.applicable은 accessible=true인 기사 2개 이상이고 공통 주제 있을 때만 true`;

  const userContent = `다음 URL의 뉴스 기사들을 분석해 주세요:\n\n${urls.map((u, i) => `${i + 1}. ${u}`).join('\n')}\n\n각 URL의 실제 기사 내용을 바탕으로 요약해 주세요.`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4000,
        system: systemPrompt,
        messages: [{ role: 'user', content: userContent }],
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || 'Anthropic API 오류' });
    }

    const rawText = (data.content || [])
      .filter(item => item.type === 'text')
      .map(item => item.text)
      .join('');

    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (!match) throw new Error('JSON 파싱 실패');
      parsed = JSON.parse(match[0]);
    }

    return res.status(200).json(parsed);

  } catch (err) {
    console.error('API 오류:', err);
    return res.status(500).json({ error: err.message || '서버 오류가 발생했습니다' });
  }
}
