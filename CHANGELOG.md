# Changelog

## [0.1.9](https://github.com/s3ntin3l8/DuomoGrid/compare/v0.1.8...v0.1.9) (2026-12-16)


### Features

* **extension:** pair the Android app by signing in to the desk ([cfbe8f9](https://github.com/s3ntin3l8/DuomoGrid/commit/cfbe8f93cf621bf97e7e9b10c3d0f3ae7025bf40))
* **extension:** pair the iOS app by signing in to the desk ([4712418](https://github.com/s3ntin3l8/DuomoGrid/commit/4712418bcf00de70a0cb8f5dbaed53d7a6ee6eb5))
* list the saved listings the map cannot show ([#99](https://github.com/s3ntin3l8/DuomoGrid/issues/99)) ([04e5566](https://github.com/s3ntin3l8/DuomoGrid/commit/04e5566eaa0db4059ca25563cf67cb236bc18e91))
* **listings:** keep server copies of listing photos and floor plans ([ca13a7d](https://github.com/s3ntin3l8/DuomoGrid/commit/ca13a7d209bd6cff066e040f03f33496e437a5d2))
* **listings:** show the stored image copies in the desk ([9050e54](https://github.com/s3ntin3l8/DuomoGrid/commit/9050e54cb640ae585a8e9e58312a6dcfbfd68889))
* **score:** let price cuts and time on the market raise the price subscore ([5c588b1](https://github.com/s3ntin3l8/DuomoGrid/commit/5c588b1d597fc257e2997a104be30c974511ba12)), closes [#105](https://github.com/s3ntin3l8/DuomoGrid/issues/105)
* **score:** let the description set the leasehold, listed-building and tenant flags ([c4123df](https://github.com/s3ntin3l8/DuomoGrid/commit/c4123df8264dae14d1685bd94d3636bb28471537))
* **score:** show a multi-family house's monthly result after rent ([e0445ca](https://github.com/s3ntin3l8/DuomoGrid/commit/e0445cac6404f5111c2d6a32a4489a7df15f3fd6))
* **score:** take the heating fuel from the description when the exposé names none ([ef63f8a](https://github.com/s3ntin3l8/DuomoGrid/commit/ef63f8a42e2a928391a2e1a403cc3b55ce9d2738))
* **score:** use the district sale band as the price reference when there is no other ([cf1e4df](https://github.com/s3ntin3l8/DuomoGrid/commit/cf1e4dfdf96cb01fc4d020caa0a02e05d63c053d))
* **settings:** offer the published heating oil price as a heating rate ([aa23072](https://github.com/s3ntin3l8/DuomoGrid/commit/aa2307223a05d8db40f624404753adeed8be8aa9))


### Bug Fixes

* **deps:** update semver to 7.8.6 to close a ReDoS advisory ([#103](https://github.com/s3ntin3l8/DuomoGrid/issues/103)) ([399ac83](https://github.com/s3ntin3l8/DuomoGrid/commit/399ac83d0984f5dc98cf8daa1026cbeb1b26860c))
* **extension:** keep a forward-auth sign-in inside the Android app's desk ([bdb2d76](https://github.com/s3ntin3l8/DuomoGrid/commit/bdb2d76847629187b393fb9623c5893ddd002843))
* **extension:** retry an Android save with no readable status, and steady its unreachable-server test ([#113](https://github.com/s3ntin3l8/DuomoGrid/issues/113)) ([43a6495](https://github.com/s3ntin3l8/DuomoGrid/commit/43a6495bc077add7ff2798a9aa06acdeae0669db))

## [0.1.8](https://github.com/s3ntin3l8/DuomoGrid/compare/v0.1.7...v0.1.8) (2026-12-13)


### Bug Fixes

* **listings:** refuse a re-save with no price over a stored exposé that has one ([acf43f8](https://github.com/s3ntin3l8/DuomoGrid/commit/acf43f82649e4f735783b64923a2ea202e8454dc))

## [0.1.7](https://github.com/s3ntin3l8/DuomoGrid/compare/v0.1.6...v0.1.7) (2026-12-13)


### Features

* **extension:** household Android app with share capture and offline outbox ([b7c9075](https://github.com/s3ntin3l8/DuomoGrid/commit/b7c90752f48fffe27935c1a24ec9c55cc03582d9))
* **extension:** household iOS app with share capture and offline outbox ([40f3e2d](https://github.com/s3ntin3l8/DuomoGrid/commit/40f3e2d9dc2e36669d4202516e098eecc55b21fc))


### Bug Fixes

* **ai:** discover provider models and omit unsupported temperature ([#60](https://github.com/s3ntin3l8/DuomoGrid/issues/60)) ([b009595](https://github.com/s3ntin3l8/DuomoGrid/commit/b009595f2be9e2e069ef9900e92b0101f37fe9fb))
* **deps:** patch cross-spawn advisory and raise minimatch override floor ([#66](https://github.com/s3ntin3l8/DuomoGrid/issues/66)) ([37f4554](https://github.com/s3ntin3l8/DuomoGrid/commit/37f4554b3d1ed8e1f877d8238041ec95c1d5f433))
* **extension:** never save a portal interstitial over a stored exposé ([3e83821](https://github.com/s3ntin3l8/DuomoGrid/commit/3e83821b914d06fe859dad45d4b0be8e0b68b7ed))

## [0.1.6](https://github.com/s3ntin3l8/DuomoGrid/compare/v0.1.5...v0.1.6) (2026-11-16)


### Features

* add LLM description extraction, in-desk AI chat, Makler inquiry, and MCP server ([#45](https://github.com/s3ntin3l8/DuomoGrid/issues/45)) ([ad227a1](https://github.com/s3ntin3l8/DuomoGrid/commit/ad227a17c96a6682378e3cf9a4ac3cd6b9b08323))
* **auth:** let the desk use forward-auth instead of a pasted ingest token ([#44](https://github.com/s3ntin3l8/DuomoGrid/issues/44)) ([7fb3775](https://github.com/s3ntin3l8/DuomoGrid/commit/7fb3775b6a4f841ecb42afbefc101786a22af0ea))
* compare buying and renting on net wealth over a horizon ([#43](https://github.com/s3ntin3l8/DuomoGrid/issues/43)) ([b15b72e](https://github.com/s3ntin3l8/DuomoGrid/commit/b15b72e00612078b9eda7cc5c9a58160c6133aa7)), closes [#36](https://github.com/s3ntin3l8/DuomoGrid/issues/36)
* **extension:** pair the popup from the open desk ([#46](https://github.com/s3ntin3l8/DuomoGrid/issues/46)) ([ae9446f](https://github.com/s3ntin3l8/DuomoGrid/commit/ae9446fd50ec5ea640743f222437357647fec9fc))
* fixed-rate period, remaining debt and rate sensitivity ([#41](https://github.com/s3ntin3l8/DuomoGrid/issues/41)) ([380b899](https://github.com/s3ntin3l8/DuomoGrid/commit/380b89917fa5b79274e2b788cad503797e418f52)), closes [#35](https://github.com/s3ntin3l8/DuomoGrid/issues/35)
* make the heating rates the owner's, per fuel ([#54](https://github.com/s3ntin3l8/DuomoGrid/issues/54)) ([6a117bf](https://github.com/s3ntin3l8/DuomoGrid/commit/6a117bf91feac3921ffa277011fd2d93b40da14a))
* open a listing summary on the map before the detail ([#50](https://github.com/s3ntin3l8/DuomoGrid/issues/50)) ([96a0743](https://github.com/s3ntin3l8/DuomoGrid/commit/96a07437c1ca0c6b1edc42e3e013b53825166f79))
* **score:** count maintenance, Grundsteuer and insurance in the monthly cost ([#38](https://github.com/s3ntin3l8/DuomoGrid/issues/38)) ([dba4e57](https://github.com/s3ntin3l8/DuomoGrid/commit/dba4e570fa518b99908299ea8142e210757718a1)), closes [#34](https://github.com/s3ntin3l8/DuomoGrid/issues/34)
* **settings:** a settings menu with market rates and energy prices ([#48](https://github.com/s3ntin3l8/DuomoGrid/issues/48)) ([636b264](https://github.com/s3ntin3l8/DuomoGrid/commit/636b264ec05afa341c1db26aa25eec1057abdda9))
* the highest price that fits the budget or a target score ([#42](https://github.com/s3ntin3l8/DuomoGrid/issues/42)) ([d54c61b](https://github.com/s3ntin3l8/DuomoGrid/commit/d54c61bfa52736a40124b557e86f93d19c7a4bc2)), closes [#37](https://github.com/s3ntin3l8/DuomoGrid/issues/37)


### Bug Fixes

* read the Destatis energy prices from the right columns ([#51](https://github.com/s3ntin3l8/DuomoGrid/issues/51)) ([5d1978f](https://github.com/s3ntin3l8/DuomoGrid/commit/5d1978f66a30890d3d5eaae7ca0877d5c01e594b))
* verify rental extraction against saved portal pages ([#55](https://github.com/s3ntin3l8/DuomoGrid/issues/55)) ([8d68aa8](https://github.com/s3ntin3l8/DuomoGrid/commit/8d68aa83b626929f4afb616b57bacc3361cc132c))

## [0.1.5](https://github.com/s3ntin3l8/DuomoGrid/compare/v0.1.4...v0.1.5) (2026-11-14)


### Features

* add the desk for saved listings ([aea4c91](https://github.com/s3ntin3l8/DuomoGrid/commit/aea4c916c8787ac748e78106a34ca649c47719ab))
* attach the extension zip to a release ([#19](https://github.com/s3ntin3l8/DuomoGrid/issues/19)) ([d6f1acc](https://github.com/s3ntin3l8/DuomoGrid/commit/d6f1acc67b14ef7d0d405faf3649e058aab94dde))
* correct a saved listing and remove it ([#20](https://github.com/s3ntin3l8/DuomoGrid/issues/20)) ([4a2225d](https://github.com/s3ntin3l8/DuomoGrid/commit/4a2225d5b9725d719b1ed81d5aac371d4b429cee))
* flag asking price against the land value and the district sale band ([#17](https://github.com/s3ntin3l8/DuomoGrid/issues/17)) ([b788ff6](https://github.com/s3ntin3l8/DuomoGrid/commit/b788ff65ee04a1ddcf3f8f8bd167973ecab91617))
* look up the Bavarian Bodenrichtwert for a saved point ([#15](https://github.com/s3ntin3l8/DuomoGrid/issues/15)) ([54591e9](https://github.com/s3ntin3l8/DuomoGrid/commit/54591e97c7235709baecddbf832903dfc9e18f04))
* price history with reductions and time on market ([#32](https://github.com/s3ntin3l8/DuomoGrid/issues/32)) ([4752429](https://github.com/s3ntin3l8/DuomoGrid/commit/47524295d217124e87f0885428d3c97d401a7bf5))
* **score:** energy source, parking and heating age in the buy score ([#33](https://github.com/s3ntin3l8/DuomoGrid/issues/33)) ([61e3e7e](https://github.com/s3ntin3l8/DuomoGrid/commit/61e3e7ea2b455b50b24f9d96cf9ace8b47670f59))
* show photos and floor plans ([#31](https://github.com/s3ntin3l8/DuomoGrid/issues/31)) ([2df7610](https://github.com/s3ntin3l8/DuomoGrid/commit/2df7610f88a13caa1625b43ab6986970496a8e0c))
* show price per m² and the last price move on the list ([#21](https://github.com/s3ntin3l8/DuomoGrid/issues/21)) ([9a5b835](https://github.com/s3ntin3l8/DuomoGrid/commit/9a5b835eb39ff45f5133ac365206f54b3d52575b))
* show saved listings on a map ([#13](https://github.com/s3ntin3l8/DuomoGrid/issues/13)) ([c067f8c](https://github.com/s3ntin3l8/DuomoGrid/commit/c067f8ce3a513e25dc90ad3f6235a374dfe9aa42))
* show the district sale band for a saved listing ([#16](https://github.com/s3ntin3l8/DuomoGrid/issues/16)) ([7b01b07](https://github.com/s3ntin3l8/DuomoGrid/commit/7b01b0748d5bc81321bd41a57deeae813bb9df39))
* store buy and rent listings and score them on the server ([b974db9](https://github.com/s3ntin3l8/DuomoGrid/commit/b974db97075f90882191fbbde2c6d7201e0b32bb))
* store the description and listing details ([#25](https://github.com/s3ntin3l8/DuomoGrid/issues/25)) ([7a09255](https://github.com/s3ntin3l8/DuomoGrid/commit/7a092553e9baa50805151fdfd725024eee293627))
* store the exposé point when the page has one ([#10](https://github.com/s3ntin3l8/DuomoGrid/issues/10)) ([68fee1e](https://github.com/s3ntin3l8/DuomoGrid/commit/68fee1ebc99acbb8134e8ead9007d0e3e322d33b))


### Bug Fixes

* install with npm ci in the session-start hook ([#4](https://github.com/s3ntin3l8/DuomoGrid/issues/4)) ([36d0164](https://github.com/s3ntin3l8/DuomoGrid/commit/36d01648474bb0e06d9563b06cef626e0f6a1d3f))
* read the current ImmoScout24 and Immowelt exposé layouts ([#24](https://github.com/s3ntin3l8/DuomoGrid/issues/24)) ([a584c94](https://github.com/s3ntin3l8/DuomoGrid/commit/a584c948424b15f81eb3190aaa107134efc5f235))
* trust the reverse proxy for client IPs; ci: validate compose files ([#18](https://github.com/s3ntin3l8/DuomoGrid/issues/18)) ([1a7344a](https://github.com/s3ntin3l8/DuomoGrid/commit/1a7344a53be15534ef36f63605bef80f956806b7))

## [0.1.4](https://github.com/s3ntin3l8/node-backend-template/compare/v0.1.3...v0.1.4) (2026-11-10)


### Bug Fixes

* **deps:** override minimatch to ^11.0.1 for the globparts DoS advisory ([#63](https://github.com/s3ntin3l8/node-backend-template/issues/63)) ([60549c8](https://github.com/s3ntin3l8/node-backend-template/commit/60549c86ccde150159ca331ff4c3945e9ca4b761))

## [0.1.3](https://github.com/s3ntin3l8/node-backend-template/compare/v0.1.2...v0.1.3) (2026-09-13)


### Bug Fixes

* correct invalid identify tags in .pre-commit-config.yaml ([#15](https://github.com/s3ntin3l8/node-backend-template/issues/15)) ([bf065a5](https://github.com/s3ntin3l8/node-backend-template/commit/bf065a58d8ac565d562e266248cc1ae8117fd502))
* **deps:** bump vitest and @vitest/coverage-v8 to ^5.0.0 ([#41](https://github.com/s3ntin3l8/node-backend-template/issues/41)) ([8a568ef](https://github.com/s3ntin3l8/node-backend-template/commit/8a568ef4ecfa54baeace25de1992f41f81d23f2d))
* **deps:** resolve 5 high-severity transitive npm audit findings ([#32](https://github.com/s3ntin3l8/node-backend-template/issues/32)) ([262c64b](https://github.com/s3ntin3l8/node-backend-template/commit/262c64b82dd8dba792e10e442712c8f8395366d0))
* **docker:** --ignore-scripts in deps and prod-deps ([#42](https://github.com/s3ntin3l8/node-backend-template/issues/42)) ([2753f43](https://github.com/s3ntin3l8/node-backend-template/commit/2753f4359d69dc641da4993169d7c8645aeb79be))
* pin typescript to ~6.0.3 -- fixes main's broken CI/CD since PR [#17](https://github.com/s3ntin3l8/node-backend-template/issues/17) ([#29](https://github.com/s3ntin3l8/node-backend-template/issues/29)) ([e18e606](https://github.com/s3ntin3l8/node-backend-template/commit/e18e6060e5c554517732476e64df97470ff75757))

## [0.1.2](https://github.com/s3ntin3l8/node-backend-template/compare/v0.1.1...v0.1.2) (2026-07-12)


### Features

* add app factory, plugins, services, routes, and tests ([711e62e](https://github.com/s3ntin3l8/node-backend-template/commit/711e62e1a59c5337f4c0f5466152d402c9852390))
* add Drizzle schema, client, seed, and migration config ([fc4563e](https://github.com/s3ntin3l8/node-backend-template/commit/fc4563ed0179973a59256e55b2274188ab3505e1))
* **db:** wire database and encryption with example users route ([6daf0c1](https://github.com/s3ntin3l8/node-backend-template/commit/6daf0c1c5d8c4a43be90bfa49d9e1951b971b541))
* **security:** add helmet, rate-limit, and env-driven CORS ([105d6d2](https://github.com/s3ntin3l8/node-backend-template/commit/105d6d2151d340deb6ac70c77979a8c8c9c5d3d6))


### Bug Fixes

* allowlist secrets: inherit false positives, enable strict detect-secrets ([#13](https://github.com/s3ntin3l8/node-backend-template/issues/13)) ([134a45f](https://github.com/s3ntin3l8/node-backend-template/commit/134a45f97ae2a5d2370399ef6406cfbde69b2472))
* **ci:** add permissions blocks so CodeQL/Release Please run ([5a5e285](https://github.com/s3ntin3l8/node-backend-template/commit/5a5e285355596ee23c843d8b4760d99a7045d725))
* **docker:** repair build stage and harden the image ([0495f08](https://github.com/s3ntin3l8/node-backend-template/commit/0495f08327dc56ec416f4105d825ef8e97173561))
* **docker:** retry npm installs on transient network errors ([516a8c8](https://github.com/s3ntin3l8/node-backend-template/commit/516a8c828922b8804f1d543acfe0e650ff111a14))
* override esbuild to 0.28.1 to close two moderate advisories ([#14](https://github.com/s3ntin3l8/node-backend-template/issues/14)) ([0612613](https://github.com/s3ntin3l8/node-backend-template/commit/06126133894ed40d0d53be8dfeee0a211465727e))
* **server:** shut down gracefully on SIGINT/SIGTERM ([fe3fce4](https://github.com/s3ntin3l8/node-backend-template/commit/fe3fce487a16cdd0eb7bd24a09d89a184e7d7795))
* switch env plugin to JSON Schema, fix tsconfig for build, remove unused zod deps ([fd885a1](https://github.com/s3ntin3l8/node-backend-template/commit/fd885a1f2d225a1ef0ecfec3f00bb1084162dda5))

## [0.1.1](https://github.com/s3ntin3l8/node-backend-template/compare/node-backend-template-v0.1.0...node-backend-template-v0.1.1) (2026-06-10)


### Features

* add app factory, plugins, services, routes, and tests ([711e62e](https://github.com/s3ntin3l8/node-backend-template/commit/711e62e1a59c5337f4c0f5466152d402c9852390))
* add Drizzle schema, client, seed, and migration config ([fc4563e](https://github.com/s3ntin3l8/node-backend-template/commit/fc4563ed0179973a59256e55b2274188ab3505e1))
* **db:** wire database and encryption with example users route ([6daf0c1](https://github.com/s3ntin3l8/node-backend-template/commit/6daf0c1c5d8c4a43be90bfa49d9e1951b971b541))
* **security:** add helmet, rate-limit, and env-driven CORS ([105d6d2](https://github.com/s3ntin3l8/node-backend-template/commit/105d6d2151d340deb6ac70c77979a8c8c9c5d3d6))


### Bug Fixes

* **ci:** add permissions blocks so CodeQL/Release Please run ([5a5e285](https://github.com/s3ntin3l8/node-backend-template/commit/5a5e285355596ee23c843d8b4760d99a7045d725))
* **docker:** repair build stage and harden the image ([0495f08](https://github.com/s3ntin3l8/node-backend-template/commit/0495f08327dc56ec416f4105d825ef8e97173561))
* **docker:** retry npm installs on transient network errors ([516a8c8](https://github.com/s3ntin3l8/node-backend-template/commit/516a8c828922b8804f1d543acfe0e650ff111a14))
* **server:** shut down gracefully on SIGINT/SIGTERM ([fe3fce4](https://github.com/s3ntin3l8/node-backend-template/commit/fe3fce487a16cdd0eb7bd24a09d89a184e7d7795))
* switch env plugin to JSON Schema, fix tsconfig for build, remove unused zod deps ([fd885a1](https://github.com/s3ntin3l8/node-backend-template/commit/fd885a1f2d225a1ef0ecfec3f00bb1084162dda5))
