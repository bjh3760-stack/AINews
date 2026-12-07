# ChatGPT 전용 및 호스팅 런타임 의존성

## 현재 코드에서 확인한 항목

- `vite.config.ts`는 `vinext`, `@cloudflare/vite-plugin`, 내부 `build/sites-vite-plugin`을 사용합니다. `package.json`에는 Vinext, Vite, Wrangler, Cloudflare Vite 플러그인이 선언되어 있습니다.
- `worker/index.ts`는 Cloudflare Worker에서 Vinext 요청 처리와 이미지 최적화를 실행하며 `ASSETS`, `IMAGES` 바인딩을 사용합니다.
- `.openai/hosting.json`은 ChatGPT Sites 프로젝트 ID를 담고 있습니다. 현재 `d1`과 `r2`는 모두 `null`입니다.
- `db/index.ts`, Drizzle 설정 및 `examples/d1/`은 D1용 골격/예제입니다. 실제 스키마는 비어 있고 운영 Site의 D1 바인딩과 테이블도 조회되지 않았습니다.
- `app/chatgpt-auth.ts`는 `oai-authenticated-user-email`, `oai-authenticated-user-full-name`, `oai-authenticated-user-full-name-encoding` 헤더와 ChatGPT의 `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback` 경로를 전제로 합니다. 저장소 코드에서 이 모듈을 가져다 쓰는 호출부는 발견되지 않아 현재 UI에서는 비활성 코드로 보입니다.
- `/search`의 통합검색은 `data/briefings.ts`와 `lib/search-index.ts`에서 브라우저용 인덱스를 만듭니다. 외부 검색 API 또는 검색용 DB는 사용하지 않습니다.
- `scripts/telegram-public-collector.py`는 공개 Telegram 웹 페이지를 수집합니다. 저장소에 API 자격증명 설정은 없습니다.

별도 설정된 수집 점수 가중치 파일이나 JSON `weights` 키는 발견되지 않았습니다. 기사 우선순위, 랭크, 신호 값과 선택/검증 규칙은 `data/briefings.ts`, `lib/`, `scripts/` 및 내보낸 `.briefing-internal/` 운영 자료에 보존되어 있습니다.

## 기존 ChatGPT Site 운영 설정

Site Version 318의 소스 SHA는 이 저장소에 내보낸 커밋과 같습니다. Site 환경 변수 목록은 0개였습니다. 읽기 전용 조회 시 다음 두 예약이 활성 상태였습니다.

- `9시 예약`: `Asia/Seoul`, 매일 `08:45`로 저장됨
- `16시 예약`: `Asia/Seoul`, 매일 `16:00`으로 저장됨

이 예약들은 GitHub 저장소의 일부가 아니라 원본 ChatGPT Site에 계속 연결되어 있습니다. 이번 이전은 Site나 예약을 수정하거나 삭제하지 않았습니다.

## 다른 호스팅으로 옮길 때 필요한 작업

이 커밋만으로 타 플랫폼에 배포되는 것은 아닙니다. Cloudflare Worker/Vinext 빌드 체인과 `ASSETS`/`IMAGES` 바인딩을 새 호스팅 환경에 설정해야 합니다. ChatGPT Sites 인증 헤더와 예약 경로는 ChatGPT dispatch 소유 기능이므로 다른 플랫폼에서는 대체 인증과 일정 실행기를 별도로 구현해야 합니다. 저장소의 기존 UI와 로컬 통합검색 자체는 소스에 그대로 보존되어 있습니다.

이 파일은 의존성 목록이며, 외부 호스팅 배포나 대체 인증을 구현하지 않았습니다.
