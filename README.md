# greek-trainer

Курс греческого для PWA на ядре https://github.com/arseniiyamnii/study-core: числа, время, алфавит, тексты и встроенная Anki-колода. Курс хранит контент, правила языка и тексты; движок и модули упражнений берутся из study-core.

Колода `deck/phrasebook.apkg` собирается генератором `phrasebook/` из приватного репозитория https://github.com/arseniiyamnii/anki-generators. Фразы правятся там, в `phrasebook/phrases/*.yaml`. Порядок пересборки описан в `phrasebook/README.md`.

Версия курса — `version` в `course.json`, semver. Pre-commit хук из `tools/pre-commit` не пропускает изменения курса без поднятой версии; правки только в `*.md` и `tools/` версию не требуют.
