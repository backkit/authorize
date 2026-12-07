# authorize
Select `storageService: mongoose` in `config/authorize.yml` to persist user permission grants and revocations. The default `memory` mode is scoped to a single application process and is suitable for tests and development. Group permissions require a separate policy design.
