# Docker Compose 배포

현재 배포는 **앱만 Docker로 실행하고 기존 Supabase Cloud를 유지**합니다.
앱 주소는 `https://gitrepotrack.walab.info`, 호스트 포트는 `127.0.0.1:3100:3000`입니다.
Compose에는 DB·Auth 컨테이너나 DB 포트가 없습니다. 브라우저와 앱 서버가 기존 Supabase HTTPS API를 사용합니다.

## Cloud를 유지하는 이유

기존 계정·학생 명단·과제 데이터와 로그인 설정을 그대로 사용할 수 있고, 서버에서 DB·Auth의
백업·업데이트·메모리 관리를 추가로 맡지 않아도 됩니다. 서버 자원이나 별도의 데이터 격리 요구가
확인되지 않은 현재 단계에서는 운영할 항목이 적은 Cloud 유지가 적합합니다.

셀프호스팅의 공식 기본 스택은 RAM 4 GB 이상, 8 GB 이상을 권장합니다. 사용하지 않는 서비스를
빼면 줄일 수 있지만 운영과 기존 데이터 이전은 별도로 필요합니다. 셀프호스팅도 같은 도메인의
경로 프록시로 제공할 수 있으므로 별도 서브도메인이 반드시 필요한 것은 아닙니다.
현재 선택한 Cloud 구성은 기존 `*.supabase.co` 주소를 사용하므로 새 Supabase 도메인이 필요하지 않습니다.

## 환경변수

루트 `.env` 하나를 Compose와 앱이 읽습니다. `.env.local`이나 `.env.production`은 따로 두지 않습니다.
처음 설정할 때만 아래 명령을 실행합니다. 기존 파일은 덮어쓰지 않습니다.

```sh
node scripts/create-env.mjs
# 기존 Cloud 환경 파일이 있다면 위 명령 대신 사용:
node scripts/create-env.mjs --from /경로/기존환경파일
```

`.env`에 다음 값을 설정합니다.

```dotenv
NEXT_PUBLIC_APP_URL=https://gitrepotrack.walab.info
APP_PORT=3100
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=existing-cloud-anon-key
SUPABASE_SERVICE_ROLE_KEY=existing-cloud-service-role-key
```

Supabase URL과 두 키는 **같은 기존 Cloud 프로젝트의 값**을 함께 복사합니다.
셀프호스팅용으로 생성한 키나 앱 도메인의 `/supabase` 주소를 넣지 않습니다.
`GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_ORG_NAME`도 기존 값을 유지합니다.
`GITHUB_APP_SLUG`는 생략하면 앱이 조회합니다. GitHub App 개인 키는 base64 PEM과 따옴표로 감싼 PEM을 지원합니다.

GitHub 로그인용 Client ID/Secret은 기존 **Supabase Dashboard → Authentication → Sign In / Providers → GitHub**에서
관리합니다. Cloud 구성의 앱 컨테이너에는 `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`,
`POSTGRES_PASSWORD`, `JWT_SECRET`이 필요하지 않습니다. 기존 `.env`에 남아 있더라도 컨테이너에 전달하지 않습니다.
`.env`는 Git과 Docker 빌드 컨텍스트에서 제외되며 서비스 키와 GitHub 비밀 키는 실행 시에만 주입됩니다.

## 로그인과 프록시 설정

먼저 Supabase Dashboard에서 기존 프로젝트가 활성 상태인지 확인합니다. 기존 URL의 DNS 조회가
실패하면 프로젝트의 일시 중지·삭제 여부와 현재 프로젝트 URL을 확인해야 합니다.
환경 파일만 바꿔서는 중지된 Cloud 프로젝트가 복원되지 않습니다.

Supabase Dashboard의 **Authentication → URL Configuration**에 다음을 설정합니다.

- Site URL: `https://gitrepotrack.walab.info`
- Redirect URLs: `https://gitrepotrack.walab.info/auth/callback**`
  (로그인과 템플릿 연결에서 사용하는 callback 쿼리 문자열을 포함하도록 제한된 경로에만 허용)

GitHub 로그인에 사용하는 OAuth 애플리케이션의 callback은 기존 Cloud 주소인
`https://<project-ref>.supabase.co/auth/v1/callback`을 유지합니다.
GitHub App Webhook URL은 `https://gitrepotrack.walab.info/api/webhooks/github`입니다.

기존 HTTPS reverse proxy는 `http://127.0.0.1:3100`으로 전달하고 원래의 `Host`,
`X-Forwarded-Proto`, `X-Forwarded-Host` 헤더를 유지해야 합니다. 예를 들어 Nginx의 전달 설정은 다음과 같습니다.
앱의 로그인·로그아웃·GitHub 설치 후 반환 주소는 `.env`의 `NEXT_PUBLIC_APP_URL`을 기준으로 만듭니다.

```nginx
location / {
    proxy_pass http://127.0.0.1:3100;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

호스트 바인딩은 Compose에서 `127.0.0.1`로 고정합니다. `.env`에 `APP_BIND_HOST=0.0.0.0`을 넣어도
외부 인터페이스로 열리지 않습니다. 컨테이너는 Docker bridge 네트워크에서 GitHub와 Supabase의 HTTPS API로 나갑니다.

## 실행과 업데이트

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
curl --fail http://127.0.0.1:3100/api/health
```

`/api/health`는 앱 프로세스의 상태만 확인합니다. DB 연결과 GitHub 로그인은 Cloud 프로젝트를 활성화하고
redirect 설정을 등록한 뒤 별도로 확인해야 합니다. 컨테이너 시작 시 Cloud DB 마이그레이션은 실행하지 않습니다.
필요한 스키마 변경은 기존 `supabase/migrations` 이력을 확인한 뒤 별도 배포 절차로 적용합니다.

```sh
docker compose logs --tail=100 backend
docker compose down
```

이전에 셀프호스팅 Compose를 실제로 실행했다면 구 서비스의 데이터 보존을 확인한 뒤 중지합니다.
이 구성은 기존 컨테이너나 DB 볼륨을 자동 삭제하지 않습니다. Cloud의 데이터에도 영향을 주지 않습니다.

브라우저 번들에 포함되는 `NEXT_PUBLIC_*` 값이 바뀌면 `docker compose up -d --build`로 재빌드합니다.

참고: [Supabase 셀프호스팅](https://supabase.com/docs/guides/self-hosting),
[Docker 요구 사양](https://supabase.com/docs/guides/self-hosting/docker),
[Auth Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls),
[GitHub 로그인](https://supabase.com/docs/guides/auth/social-sign-in/auth-github).
