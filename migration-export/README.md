# ChatGPT Site migration export

기준 원본은 [AI Storage Technology Intelligence](https://ai-storage-intelligence.bjh3760.chatgpt.site/)의 Site Version 318이며, 이 버전이 가리키는 소스 커밋은 `6c118036f0bb4c77979eacd291d974ffcb570918`입니다. `source-export-manifest.json`은 해당 커밋의 파일별 SHA-256과 크기를 기록합니다.

## 포함된 내보내기

- `data/briefings.json`: UI가 사용하는 전체 뉴스, 시장조사, Tech Blog 및 브리핑 기록
- `data/snapshot-index.json`: 180개 Snapshot ID, 날짜, 시간, 상태 및 항목별 개수
- `data/search-index.json`: 원본 `lib/search-index.ts`로 생성한 통합검색 자료
- `data/toms-catchup.json`: 별도 Tom's Hardware catch-up 후보 40건
- `data/published-item-ledger.json`: 공개된 기사 URL과 제목 기준 중복 방지 원장
- `data/operational-state.tar.gz`: `.briefing-internal/`의 저장된 운영 자료 423개를 담은 별도 압축본. 원본 폴더도 저장소 루트에 보존
- `data/operational-state-manifest.json`: 운영 자료 전체 파일 경로, 크기, SHA-256
- `data/database-overview.json`: 원본 Site의 실시간 DB 조사 결과
- `data/site-runtime-inventory.json`: Site 버전, 런타임 변수 개수 및 기존 예약의 읽기 전용 목록
- `data/reconciliation.json`: 이전 전후 대조 기준과 미이전 항목

## 대조 기준

원본 브리핑에는 Snapshot 180건, 서로 다른 날짜 96일, 주요 뉴스 1,382건, 시장조사 384건, Tech Blog 765건이 있습니다. 통합검색 인덱스는 이 자료의 2,531개 항목으로 재생성했습니다. 저장된 원본 UI 데이터와 별도 JSON export의 수는 이 값과 일치해야 합니다.

원본 Site의 D1 조회 결과는 바인딩 0개, 테이블 0개, 행 0개였습니다. 따라서 DB 행 누락은 없으며, 실제 저장 데이터는 소스의 파일 기반 자료로 보존했습니다.

`operational-state.tar.gz`에는 381개 JSON과 42개 HTML/스크립트 등 총 423개 운영 파일이 그대로 들어 있습니다. 체크포인트, Telegram 앵커/수집 상태, 후보, 검증 및 운영 로그가 포함됩니다. `attempt_log`는 28개 파일, `anchor` 키는 7개 파일에서 확인했습니다. 과거 72시간 비교 기록은 `rolling_ledger_readable` 4개, `semantic_72h_comparison_passed` 6개 파일에 있습니다. 다만 현재 기준의 독립적인 72시간 원장 파일은 없고, 일부 최신 브리핑은 원장 부재로 비교를 건너뛴 것으로 표시합니다.

`data/briefings.ts`의 중복 방지 원장은 `published-item-ledger.json`으로 별도 내보냈습니다. 이 원장은 공개 기사 URL/제목 기준이며, 72시간 비교 원장과는 다른 자료입니다.

## 비밀값과 운영 상태

Site 환경 변수 목록은 비어 있었습니다. Site 인증 우회 토큰이나 단기 소스 저장소 자격증명은 내보내거나 커밋하지 않았습니다. 기존 `9시 예약`과 `16시 예약`은 원본 ChatGPT Site에 그대로 남아 있으며 GitHub에서는 다시 만들지 않았습니다.

원본 소스 Git 이력은 복사하지 않았습니다. 현재 실행 소스 파일 전체와 저장된 데이터만 커밋해 과거 이력에 남아 있을 수 있는 자격증명까지 가져오지 않도록 했습니다.

`.gitignore`는 이 저장소에서 운영 파일을 계속 추적할 수 있도록 `.briefing-internal/` 제외 규칙을 제거하고, 로컬 `.env*` 자격증명을 제외하도록 조정했습니다. 원본 규칙은 `data/source-original-gitignore.txt`에 보존했습니다.

ChatGPT Sites와 Cloudflare 런타임 의존성은 [`runtime-dependencies.md`](runtime-dependencies.md)에 정리했습니다.
