# PřímoCAD 0.9

Lokální přímé modelování pro STL s českým ovládáním myší a rozměry v milimetrech.

## Spuštění

Zavřete server starší verze. Rozbalte celý ZIP do vlastní složky a spusťte **Spustit.cmd**. Aplikace se otevře ve výchozím prohlížeči; okno serveru ponechte běžet a po práci zavřete. Nespouštějte samotný index.html dvojklikem.

Není nutná instalace Node.js, Pythonu ani internet. Potřebujete Windows PowerShell 5.1 nebo novější a moderní prohlížeč s WebGL2, WebAssembly a import maps. Server naslouchá pouze na 127.0.0.1, standardně na portu 8765; při obsazení zkouší dalších devět. Knihovny jsou přibalené. ExecutionPolicy Bypass platí jen pro proces spouštěče a nemění systémové nastavení. Centrální firemní politika může skripty blokovat.

## Novinky 0.9

Vysunutí má samostatnou volbu Přidat / Ubrat. Přepnutí operace nemění vzdálenost ani směr. Přidat spojí vysunutý objem s modelem, Ubrat odečte jeho průnik s modelem. Směr určuje znaménko vzdálenosti, tlačítko Obrátit směr nebo tažení v pracovním prostoru. Platí také pro text obtočený po válci. Náhled je zelený při přidávání a oranžový při ubírání. Historie obnovuje operaci i vzdálenost.

Příklad: profil na rovině XY a vzdálenost +5 mm vždy vytvoří stejný objem směrem +Z. Přidat jej připojí, Ubrat jej z existujícího tělesa vyřízne. Část objemu mimo těleso nemá při ubírání žádný účinek.

## Novinky 0.8

Sousední hrany mohou mít různé poloměry, například R 1, R 2 a R 3. Program je rozpozná samostatně a společný roh lokálně přepočítá na prostorový přechod. Stejné rádiusy nadále používají kulový roh. Není potřeba měnit rozsah na celý obrys.

Větší poloměr než na sousední hraně ani odhad nedostatku místa už operaci předem nezakazují. Také režim celého obrysu zkouší větší poloměry a proměnlivý průřez. Posuďte náhled, potvrďte výsledek a v případě potřeby použijte Zpět. Extrémní hodnoty mohou změnit, překrýt nebo odstranit části modelu; takový výsledek není automaticky posuzován podle použitelnosti. Pokud samotné geometrické jádro nedokáže vytvořit zobrazitelnou síť, původní krok zůstane zachován.

Ukázky: examples/model-variable-radii.primocad.json obsahuje hrany R 1, R 2 a R 3. V examples/model-different-corners.primocad.json je kopie dodaného modelu s novými rádiusy R 2 a R 1,5 navázanými na původní R 1.

## Novinky 0.7

Třetí hrana ve společném pravouhlém rohu nyní rozpoznává oba předchozí rádiusy. Při stejném poloměru vytvoří společný kulový přechod tečný ke všem třem zaoblením. Není potřeba přepínat na celý obrys. Ověřeno na dodaném projektu i všech šesti pořadích zaoblování a na natočeném rohu. Různé poloměry tří hran zatím nejsou podporované; program vysvětlí nutnost stejného poloměru.

V examples/model-three-edge-corners.primocad.json je kopie nově dodaného modelu s dokončenou horní zadní hranou a svislou přední hranou velkého bloku, obě R 1 mm. Původní model zůstává beze změny.

## Novinky 0.6

Vybraná hrana s již zaoblenými konci nyní automaticky vytvoří lokální rohové přechody. Ověřeno na přiloženém modelu: velká hrana i hrana výstupku s R 1 mm. Kopie výsledku je v examples/model-local-corners.primocad.json.

## Text a zaoblení

### Vektorový text na rovině

1. Vyberte rovnou plochu modelu nebo základní rovinu a zvolte **Text**.
2. Napište jeden řádek textu, vyberte font a nastavte výšku obrysů v milimetrech. Ta odpovídá skutečné výšce zadaného nápisu včetně diakritiky a dolních dotahů, nikoli typografické velikosti em.
3. Zadejte polohu X/Y a zarovnání. Kliknutím do pracovní plochy můžete polohu také nastavit. Zelený náhled odpovídá zvolenému fontu.
4. Klikněte na **Vložit text do skici**. Obrysy písmen se stanou běžnými plochami; automaticky se vyberou plochy písmen a jejich vnitřní otvory zůstanou nevybrané.
5. Zvolte **Vytáhnout**. Přidat vytvoří reliéf. Pro rytí zvolte Ubrat a směr do materiálu. Pro spojení reliéfu s tělesem musí text ležet na jeho ploše. Potvrzení zachovává aktuální pohled.

Přibalené fonty: DejaVu Sans, DejaVu Sans Bold, DejaVu Serif a DejaVu Sans Mono. Všechny podporují českou diakritiku. Tlačítkem **Načíst vlastní font** otevřete soubor TTF, OTF nebo WOFF (nejvýše 15 MB). Není to automatický seznam fontů nainstalovaných ve Windows. WOFF2 a některé variabilní/barevné fonty podporovány nejsou. Font se zpracovává lokálně a nikam se neposílá. Chybějící znak se ohlásí místo tichého nahrazení.

Limit je jeden řádek a nejvýše 120 znaků. Příliš složitý text může narazit také na limit bodů skici. Písmena se po vložení chovají jako geometrie; pro změnu nápisu použijte Zpět a vložte upravený text. Projekt ukládá výsledné obrysy, takže k opětovnému otevření není původní font potřeba.

### Text obtočený po válci

1. Nástrojem **Vybrat plochu** klikněte na vnější bok pravidelného válce.
2. Zvolte **Text**. Aplikace rozpozná poloměr a osu, i když je válec natočený.
3. Nápis se obtočí kolem obvodu. X je délka po obvodu v mm od místa výběru, Y je vzdálenost podél osy od spodního čela. Výchozí zarovnání je na střed; výchozí svislá poloha vystředí nápis na výšku válce.
4. Po vložení do skici zvolte Přidat pro reliéf nebo Ubrat pro rytí a samostatně nastavte směr vysunutí. Vysunutí probíhá radiálně a kopíruje křivost válce. Nejde o rovný text přiložený k válci.

Nápis musí být celý mezi čely. Šířka může zabírat nejvýše 324° obvodu a hloubka rytí musí být menší než 80 % poloměru. Obtočení má výpočetní limit složitosti; při překročení zkraťte nebo zmenšete text. Válcová skica se ukládá s projektem.

Podporován je pravidelný vnější válec. Obecná projekce na libovolný povrch, kouli, kužel, vnitřní bok otvoru nebo už výrazně upravený válec zatím není implementována. V takovém případě aplikace operaci odmítne s vysvětlením. Obtočení se v této verzi nabízí pro Text; běžné ruční kreslení zůstává rovinné.

### Zaoblení hran a navazujících oblouků

**Výběr hrany:** zapněte Zaoblit hranu a klikněte do vzdálenosti přibližně 10 obrazových bodů od viditelné hrany. Dosah zůstává stejný při změně zoomu. Výběr upřednostňuje nejbližší viditelnou hranu; skryté hrany přes těleso nevybírá. Vybraná hrana zůstane zlatě zvýrazněná i při příliš velkém poloměru. Chybová zpráva tedy neznamená ztracený výběr a poloměr můžete rovnou změnit.

**Vybraná hrana + lokální rohy:** pro jednu vypuklou hranu dvou rovinných ploch. Kontrola sousedního povrchu už automaticky neodmítá rovnou hranu jen proto, že jinde na téže ploše navazuje zaoblení. Ověřeny jsou i velmi úzké rovinné plochy.

Lokální režim automaticky rozpoznává pravidelné čtvrtkruhové konce pravouhlé vypuklé hrany. Propojí je s novým zaoblením bez změny ostatního obvodu. Nový poloměr může být menší i větší než původní. Tři různé poloměry propojuje lokální prostorový přechod; tři stejné kulový roh. Jde o lokální prostorový přechod, ne obecný CAD fillet pro libovolný povrch.

**Celý obrys plochy (i oblouky):** samostatná volba pro celý vypuklý obvod nebo kruhový okraj čela válce:

1. Vyberte hranu, kterou chcete upravit.
2. Vpravo přepněte **Rozsah zaoblení → Celý obrys plochy (i oblouky)**.
3. Zkontrolujte zlaté zvýraznění: operace upraví **celý obvod této plochy**, ne pouze vybraný rovný úsek. Pokud je zvýrazněná jiná sousední plocha, přepněte **Sousední plocha → Druhá sousední plocha**.
4. Zvolte poloměr a posuďte náhled. Větší rádius než na stávajícím oblouku se nyní také pokusí vypočítat.
5. Potvrďte náhled. Natočení, posun a zoom pohledu se zachovají, funguje Zpět/Vpřed i export STL.

Příklad: zaoblete svislé rohy kvádru poloměrem 3 mm. Potom vyberte hranu horního čela, zvolte celý obrys a opět R 3 mm. Horní zaoblení nyní pokračuje přes existující oblé rohy místo náhlého ukončení v koncích rovné části.

Režim obrysu podporuje vypuklý vnější obrys jedné rovinné plochy bez otvorů. Proměnlivý průřez se také zkusí vypočítat; původní povrch se s výsledkem protne. Vnitřní kouty, obrysy s otvory, konkávní části a obecné prostorové rohové přechody podporovány nejsou. Nové zaoblení proto není obecnou náhradou všech fillet operací B-rep CAD. Omezení jsou ověřována před potvrzením.

Geometrie nového přechodu je tvořena jemnými řezy kruhového profilu a následným propojením sítě. Počet vrcholů se u složitějšího obrysu může zvýšit; výpočty a export tak mohou trvat déle. Obrys se čistí s tolerancí nejvýše 0,0001 mm. Prostorový přechod různých poloměrů se vzorkuje a síť se zjednodušuje s tolerancí 0,1 % největšího místního rádiusu. Kruh i rádius zůstávají v STL aproximací trojúhelníky.

## Oprava 0.3.1

Potvrzení vysunutí zachovává natočení, přiblížení a posun kamery. Skica zůstane dostupná pro další modelování bez automatického přepnutí na kolmý pohled.

## Novinky 0.3

- Zoom kolečkem drží bod pod kurzorem. Oddálení na jednom místě a přiblížení na jiném umožní posouvat model po obrazovce.
- Jednotná historie pro kreslení i těleso: zpět/vpřed vrací jednotlivé body a úsečky, uzavření obrysu, tvary, vymazání skici a vysunutí. Limit je 100 kroků. Kamera a výběry oblastí samy nevytvářejí kroky historie; vracení kreslení nemění aktuální pohled.
- Lomená čára už neblokuje nástroje. Přepnutí ji dokončí bez přidané uzavírací úsečky. Rozpoznání výplně běží už během kreslení.
- Tlačítko Vytáhnout buď otevře vysunutí vybraných oblastí, nebo přepne na jejich výběr s návodem. Vybrat vše funguje i s aktivní čárou.

## Funkce z verze 0.2

- Hladké stínování válcových boků se zachováním ostrých čel a řezných hran. Zakřivený bok lze zvýraznit jako souvislou plochu, nikoli jednotlivé dílky.
- Nové kruhy mají adaptivní jemnost podle poloměru: výchozí odchylka obvodu 0,001 mm, minimum 256 a maximum 8 192 dílků. Jde o jemnější skutečnou geometrii i v STL. Při dosažení limitu může být odchylka větší než zvolená.
- Odstraněn umělý přesah vysunutí, který mohl při částečném překrytí vytvořit tenký lem.
- Lomená čára klikáním a volná ruka tažením. Přichytávání k bodům i úsečkám pomáhá spojovat hranice.
- Více tvarů v jedné skice. Průsečíky, překryvy a rozdělující čáry vytvoří samostatné uzavřené oblasti, včetně uzavřených mezer mezi jinými tvary.
- Všechny uzavřené oblasti jsou vyplněné: modré nevybrané, zelené vybrané. Vysunují se jen zelené části. Sousední vybrané oblasti se spojí.
- Skica po vysunutí zůstává pro další operaci a ukládá se s projektem. Otevřete také projekty z verze 0.1.

## Rozdělení skici a výběr částí

1. Vyberte rovinu nebo rovnou plochu. Nakreslete obdélník tažením. Alternativně vyplňte polohu a rozměry vpravo a klikněte na **Přidat podle rozměrů**. Poloha je u obdélníku levý dolní roh, u kruhu střed.
2. Zvolte **Lomená čára**, klikněte na jednu stranu obdélníku a potom na protilehlou stranu. Klikněte na **Ukončit čáru bez uzavření**. Vzniknou dvě samostatné oblasti.
3. Zvolte **Oblasti** a klikněte do požadované části. Zelená znamená vybranou oblast. Stejný výběr je v seznamu vpravo. Vnořené hranice nabízejí zvlášť vnitřek i okolní prstenec; překryvy samostatné části.
4. Zvolte **Vytáhnout**, nastavte výšku a potvrďte. Vysune se pouze výběr. Skica zůstane na původní rovině, výběr se zruší a můžete vysunout další oblast na jinou výšku.
5. Pro kreslení na nové ploše ji vyberte nástrojem **Vybrat plochu**. Výběr jiné plochy nebo základní roviny opustí dosavadní skicu; pro její zachování nejprve uložte projekt.

V náhledu vysunutí lze výběr změnit kliknutím do oblastí nebo v seznamu vpravo. Tažení mění vzdálenost, kliknutí bez tažení přepíná oblast. Každou objemovou operaci je potřeba potvrdit tlačítkem.

## Ruční kreslení a spojování

**Lomená čára:** klikáním přidávejte navazující úsečky. Klikněte na první bod nebo na **Uzavřít tvar z úseček** pro spojení konce se začátkem. Tlačítko **Ukončit čáru bez uzavření** ponechá otevřenou čáru, například pro rozdělení již uzavřené oblasti. Přepnutí nástroje čáru automaticky dokončí bez přidání další úsečky; není nutné hledat zvláštní tlačítko ukončení.

**Volná ruka:** kreslete držením levého tlačítka a skončete u počátečního bodu pro uzavření. Jinak zůstane otevřený tah; lze jej doplnit další čarou nebo použít **Uzavřít poslední tah**. Tah se mírně zjednoduší podle přiblížení.

Otevřené hranice se samy nevyplňují. Přichytávání k bodům a hranicím má dosah přibližně 9 obrazových bodů. Větší mezeru je nutné dokreslit. Při více vzniklých oblastech se výběr vynuluje, aby aplikace nehádala zamýšlenou část. Skica podporuje nejvýše 20 000 úseček; ukládání nejvýše 1 000 čar/tvarů.

**Zpět / Vpřed** vrací jednotlivé body a úsečky aktivní lomené čáry, uzavření tvaru, celé nakreslené obdélníky/kruhy a tahy volnou rukou i změny tělesa. Při práci na novém kroku po vrácení se starší větev vpřed zruší. **Nová prázdná skica** odstraní čáry na aktuální rovině a zachová těleso.

## Vysunutí a pohyb

Přidat spojí vysunutý objem s modelem. Ubrat odečte jeho průnik s modelem. Znaménko vzdálenosti určuje pouze směr a operaci nemění; použít lze také tlačítko Obrátit směr. Nové těleso lze přidat v obou směrech. Celou rovnou plochu upravíte jejím výběrem a nástrojem Vytáhnout bez kreslení.

Zakřivený bok lze vybrat jako celek, ale zatím na něm nelze založit rovinnou skicu ani přímo měnit poloměr. Vyberte čelo válce nebo základní rovinu.

Kolečko přibližuje a oddaluje k bodu pod kurzorem, pravé tlačítko otáčí, prostřední posouvá. Při kreslení a výběru oblastí pravé tlačítko posouvá. Nástroj **Otáčet pohled** umožní otáčení levým tlačítkem. Připravené pohledy jsou vlevo. Klávesové zkratky nejsou potřeba.

## Ukládání a export

**Uložit projekt** stáhne model.primocad.json s aktuálním tělesem a dokončenými čarami jedné pracovní skici, včetně její roviny. Neukládá historii operací, aktivní nedokončený tah, výběr oblastí ani pohled. Lze uložit i samotnou skicu bez tělesa.

**Otevřít** načte také projekty 0.1. Jejich hrubé kruhy se automaticky geometricky nezjemní: hladké stínování se použije, ale pro jemnější obrys vytvořte kruh znovu.

Každá potvrzená změna a dokončená čára se pokusí uložit i do místního úložiště prohlížeče. Závisí na prohlížeči, profilu a portu a nenahrazuje ruční uložení. Zpět/vpřed uchovává nejvýše 100 úprav kreslení a tělesa v relaci; vrací se také skica odpovídající danému kroku. Zoom a posun kamery se do historie neukládají a při vracení zůstávají zachované.

**Export STL** obsahuje pouze těleso jako binární uzavřenou trojúhelníkovou síť. Více oddělených částí se exportuje společně. STL neukládá jednotky; ve sliceru zvolte milimetry.

## Omezení a ověření

Jádro Manifold pracuje s trojúhelníkovou sítí, nikoli s analytickými válci v B-rep CAD. Nové kruhy mají mnohem jemnější skutečný obvod, ale stále polygonální. Souřadnice výsledné sítě jsou float32. Zaoblování podporuje přímé vypuklé hrany a vnější vypuklé obrysy rovinných čel se stálým průřezem v hloubce rádiusu. Chybí zkosení, oblouky jako samostatný nástroj, rotace profilů, přesuny těles, vazby/kóty, STEP a import STL.

Testy s dostupným Node.js: node --test tests/core.test.mjs tests/sketch.test.mjs tests/interface.test.mjs tests/navigation.test.mjs tests/text-features.test.mjs tests/fillet-chains.test.mjs

Verze 0.5 prošla 48 automatickými testy. Zahrnují všechny čtyři fonty s češtinou, otvory písmen, reliéf a rytí, obtočení po natočeném válci, spojení textu s tělesem, uloženou válcovou skicu, všech 12 hran kvádru, odmítnutí nepodporovaných hran, výběr rovné plochy po zaoblení a dřívější funkce kreslení, historie a zoomu.

Verze 0.5 navíc ověřuje úzké plochy po sousedním rádiusu, výběr v obrazových bodech, čtyři navazující zaoblené rohy se stejným rádiusem, natočené profily, kruhový obrys válce, odmítnutí příliš velkých rádiusů a zachování jiných částí modelu. Kontroluje také, že propojení sítě nevytváří falešné diagonální hrany.

Samostatně byly provedeny testy ve skutečném headless Chrome s WebGL vykreslováním přes SwiftShader: český 3D text, text na válci, výběr a zaoblení hrany s náhledem, rytí do rovné plochy zaobleného modelu a stažení binárního STL. Prohlížeč nezaznamenal JavaScriptové chyby a struktura staženého STL byla ověřena. Automatický test rozhraní navíc používá skutečné obsluhy událostí a geometrie Three.js s náhradou rendereru.


Zdrojové soubory jsou přibalené: core.mjs (objemová geometrie), sketch.mjs (oblasti skic), shading.mjs (hladké stínování s ostrými hranami), text.mjs (vektorové obrysy textu), features.mjs (válce, hrany a zaoblení), fillet-loft.mjs (navazující rádiusy a výběr v obrazových bodech), local-fillet.mjs (rozpoznání návazností), variable-corner.mjs (prostorový přechod různých poloměrů), app.mjs (rozhraní). Pro běžné použití Node.js potřeba není.

Závislosti: Three.js 0.160.1 (MIT), Manifold 3.1.1 (Apache-2.0), OpenType.js 1.3.4 (MIT) a fonty DejaVu 2.37. Licence jsou ve vendor/OPENTYPE-LICENSE.txt a vendor/fonts/LICENSE.txt, vedle licencí původních knihoven. Licence jsou ve vendor. Dokumentace jádra: https://manifoldcad.org/docs/jsapi/ . V aplikaci nejsou použity grafické podklady DesignSpark ani Ansys.
