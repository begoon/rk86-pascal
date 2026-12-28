# Источники

- **`original/PASCAL.PKI`** - каталог [rk86.ru](https://rk86.ru/catalog#PASCAL.PKI),
  репозиторий [rk86-js](https://github.com/begoon/rk86-js).
- **Руководство**: «Кассета с программным обеспечением для ПЭВМ "Микроша".
  Выпуск 13. Руководство по эксплуатации», 1990, с. 34-40, раздел 4.1.9
  «Транслятор с языка Паскаль».
  [Сканы](https://raw.githubusercontent.com/xintrea/mytetra_syncro/master/base/15775215065m0wm6tqhh/1577519947483lzc0d0f.zip),
  [страница](https://webhamster.ru/mytetrashare/index/mtb0/1577521506yro5d12tpc).
- **Версия для «Микроши»** `pascal.rkm` и программы MORSKOY, PITON, STENA:
  [архив](https://raw.githubusercontent.com/xintrea/mytetra_syncro/master/base/15775224309k1kox4as2.zip).
  Все три программы компилируются этой версией для РК и доходят до заставки.
  В репозиторий они не включены: там указан домашний адрес автора.
- **Тексты процедур на Паскале**:
  [архив](https://raw.githubusercontent.com/xintrea/mytetra_syncro/master/base/1577522522up0nwpjzf6.zip).
- **Для сравнения языка**:
  [Йенсен, Вирт. Pascal User Manual and Report](https://archive.org/details/h42_Pascal_User_Manual_and_Report_Second_Edition),
  2-е изд.; [руководство HiSoft Pascal 4T](https://spectrumcomputing.co.uk/pub/sinclair/games-info/h/HiSoftPascal4T.txt).
  Признаки Turbo Pascal и UCSD Pascal указаны по памяти, без сверки
  с руководствами.

## Авторство

В самой программе есть заставка «PASCAL-МФТИ» и невидимая подпись «ГЛУЩЕНКО».
Других сведений об авторе в открытых источниках я не нашёл. Редактор - «Микрон»
1988 года, тот же, что в `ED-DSSM.RKR` и `EDMASM.PKI`. Отличаются 111 байтов
из 2048, из них 103 - перенос рабочей области на 4000; буфер блока изменён.
Исходный текст редактора - в
[rk86-disasm-micron](https://github.com/begoon/rk86-disasm-micron).

## Что не выяснено

- Дата написания: известен только год руководства, 1990.
- Когда и кем сделан перенос на Радио-86РК.
- Происходит ли компилятор от другого, более раннего. Сравнивать было не с чем.
