export type Language = 'en' | 'fi';
const words: Record<string, string> = {
  wood: 'puu', stone: 'kivi', food: 'ruoka', water: 'vesi', clay: 'savi', sand: 'hiekka',
  coal: 'hiili', 'copper ore': 'kuparimalmi', 'iron ore': 'rautamalmi', limestone: 'kalkkikivi',
  'iron ingots': 'rautaharkot', 'copper ingots': 'kupariharkot', glass: 'lasi', 'throwing stones': 'heittokivet',
  'iron pickaxe': 'rautahakku', fists: 'nyrkit', stick: 'keppi', axe: 'kirves', saw: 'saha', pickaxe: 'hakku',
  stones: 'kivet', road: 'tie', terrain: 'maasto', paint: 'maali', idle: 'lepo', torch: 'soihtu', 'repair part': 'korjausosa',
};
const text: Record<string, string> = {
  'Language': 'Kieli', 'BEGIN A WORLD': 'ALOITA MAAILMA', 'World name': 'Maailman nimi',
  'World seed': 'Maailman siemen', 'Character name': 'Hahmon nimi', Introduction: 'Alkuopastus',
  'Guided introduction': 'Ohjattu alku', 'Free exploration': 'Vapaa tutkiminen', Outfit: 'Asu',
  'CUSTOMIZE CHARACTER': 'MUOKKAA HAHMOA', 'NEW WORLD': 'UUSI MAAILMA', CONTINUE: 'JATKA',
  'NEW EARTH WORLD': 'UUSI MAAPALLO',
  'Classic saves are not supported. Start a new Earth world.': 'Klassisia tallennuksia ei tueta. Aloita uusi maapallo.',
  'LOADING EARTH…': 'LADATAAN MAAPALLOA…',
  'Could not load Earth terrain. Try again when connected.': 'Maapallon maastoa ei voitu ladata. Yritä uudelleen verkkoyhteydellä.',
  'EXPORT SAVE': 'VIE TALLENNUS', 'IMPORT SAVE': 'TUO TALLENNUS', 'INSTALL GAME': 'ASENNA PELI',
  'Choose a save file': 'Valitse tallennustiedosto', PAUSED: 'TAUKO', RESUME: 'JATKA',
  'CONTROLS GUIDE': 'OHJAUSOPAS', 'Close controls guide': 'Sulje ohjausopas',
  'Close pause menu': 'Sulje taukovalikko', 'Cancel building placement': 'Peru rakennuksen sijoitus',
  'EXPEDITION RECORD': 'RETKIPÄIVÄKIRJA', 'WORLD ATLAS': 'MAAILMANATLAS', 'Close world atlas': 'Sulje maailmanatlas',
  Scale: 'Mittakaava', World: 'Maailma', Continent: 'Manner', Region: 'Alue', Local: 'Paikallinen',
  'Zoom out': 'Loitonna', 'Zoom in': 'Lähennä', 'Interactive world atlas': 'Vuorovaikutteinen maailmanatlas',
  'Select a destination on the map.': 'Valitse määränpää kartalta.',
  'TRAVEL TO SELECTION': 'SIIRRY VALITTUUN PAIKKAAN', 'RETURN TO PREVIOUS PLACE': 'PALAA EDELLISEEN PAIKKAAN',
  'Confirm map travel': 'Vahvista karttasiirtymä', 'Travel to this location?': 'Siirry tähän paikkaan?',
  'Build the automatic roof?': 'Rakennetaanko automaattinen katto?',
  'Only enclosed areas with floors will be roofed.': 'Vain suljetut lattialliset alueet katetaan.',
  'YES, RIGHT AWAY': 'KYLLÄ, HETI', 'NO, NOT YET': 'EI VIELÄ', 'Not yet': 'Ei vielä',
  'CONFIRM TRAVEL': 'VAHVISTA SIIRTYMINEN', CANCEL: 'PERUUTA',
  'Old World layer: historical places and borders are not yet mapped or explorable. New World settlements and borders appear only when simulated.':
    'Vanhan maailman taso: historiallisia paikkoja ja rajoja ei ole vielä kartoitettu tai toteutettu. Uuden maailman kylät ja rajat näytetään vain todellisen simulaation perusteella.',
  'Marker name': 'Merkin nimi', 'ADD MARKER': 'LISÄÄ MERKKI', 'MEASURE ROUTE': 'MITTAA REITTI',
  'Marker location': 'Merkin sijainti', 'Player position': 'Pelaajan sijainti', 'Map selection': 'Valittu karttakohta',
  'Tap the map to add route points. Distances are straight-line on the globe, not travel paths.':
    'Lisää reittipisteitä painamalla karttaa. Etäisyydet ovat suoria maapallon pinnalla, eivät kulkureittejä.',
  'FINISH ROUTE': 'VALMIS', 'CANCEL ROUTE': 'PERU REITTI',
  'Select a destination on the map first': 'Valitse ensin kohta kartalta',
  'Map marker added': 'Karttamerkki lisätty', 'Map marker removed': 'Karttamerkki poistettu',
  'Marker limit reached': 'Karttamerkkien enimmäismäärä saavutettu',
  'Route point limit reached': 'Reittipisteiden enimmäismäärä saavutettu',
  'Map terrain is unavailable': 'Karttamaasto ei ole käytettävissä',
  'New World: living settlements': 'Uusi maailma: elävät kylät',
  'Old World: historical reference': 'Vanha maailma: historiallinen kartta',
  'SETTLEMENTS AND VOTES': 'KYLÄT JA ÄÄNESTYKSET',
  'Green: living influence, not private ownership. Dashed brown: fixed pre-collapse borders and places (Natural Earth 5.1.2), not current settlements or terrain.':
    'Vihreä: elävä vaikutusalue, ei yksityisomistus. Ruskea katkoviiva: vanhat rajat ja paikat (Natural Earth 5.1.2), ei nykyinen asutus tai maasto.',
  'Owned enclosed homes and living owners determine growth. Limits affect new admissions, never evict existing residents. NPC ballots use trust and housing pressure.':
    'Omistetut suojatut kodit ja elävät omistajat määräävät kasvun. Rajat koskevat uusia asukkaita eivätkä häädä nykyisiä. NPC:t äänestävät luottamuksen ja asuntotilanteen perusteella.',
  'No inhabited enclosed homes yet.': 'Ei vielä asuttuja suojattuja koteja.',
  'Limits apply to new homes and follow orders inside the influence area. Overlapping areas use the nearest proportional center, never reassign private property.':
    'Rajat koskevat uusia koteja ja seuraamiskäskyjä vaikutusalueella. Päällekkäisillä alueilla käytetään suhteellisesti lähintä keskustaa. Yksityisomistus ei muutu.',
  'Resident limit': 'Asukasraja', 'Follower limit': 'Seuraajaraja', 'Territory cap (m)': 'Aluerajan yläraja (m)',
  Rule: 'Sääntö', 'Proposed value': 'Ehdotettu arvo',
  'PROPOSE RULE': 'EHDOTA SÄÄNTÖÄ', 'VOTE YES': 'ÄÄNESTÄ KYLLÄ', 'VOTE NO': 'ÄÄNESTÄ EI',
  'Last vote: passed': 'Viimeisin äänestys: hyväksytty', 'Last vote: rejected': 'Viimeisin äänestys: hylätty',
  'Only a resident may propose a rule': 'Vain asukas voi ehdottaa sääntöä',
  'A vote is already open': 'Äänestys on jo käynnissä', 'Rule value is out of range': 'Säännön arvo ei ole sallituissa rajoissa',
  'Existing residents cannot be evicted by this vote': 'Nykyisiä asukkaita ei voi häätää äänestämällä',
  'Settlement is unavailable': 'Kylän tiedot eivät ole käytettävissä',
  'Rule proposed. Residents vote according to trust and available housing.': 'Sääntöä ehdotettu. Asukkaat äänestävät luottamuksen ja asuntotilanteen perusteella.',
  'Only eligible residents with an uncast ballot may vote': 'Vain äänioikeutettu vielä äänestämätön asukas voi äänestää',
  'Settlement vote concluded. The Atlas shows the result.': 'Kylän äänestys päättyi. Tulos näkyy Atlaksessa.',
  'Settlement follower limit reached. Propose a new limit in the Atlas.': 'Kylän seuraajaraja on täynnä. Ehdota uutta rajaa Atlaksessa.',
  'Historical map unavailable. Toggle the layer to retry. Living settlements and travel remain available.':
    'Historiallinen kartta ei ole käytettävissä. Kytke karttataso uudelleen yrittääksesi. Elävät kylät ja karttasiirtymät toimivat.',
  'A safe overnight stay earned guest trust.': 'Turvallinen yöpyminen lisäsi vieraan luottamusta.',
  'Exit the ladder or tool before map travel': 'Poistu tikkailta tai työkalusta ennen karttasiirtymää',
  'Map travel unavailable: collision data could not be verified': 'Karttasiirtymä ei onnistu: törmäystietoja ei voitu varmistaa',
  'No safe landing found near the selected point': 'Valitun kohdan läheltä ei löytynyt turvallista paikkaa',
  'Map travel failed; the previous location was retained': 'Karttasiirtymä epäonnistui; aiempi sijainti säilyi',
  'Map travel was saved; reload to restore the destination': 'Karttasiirtymä tallennettiin; lataa peli avataksesi määränpään',
  'Map travel complete': 'Karttasiirtymä valmis',
  'Movement and camera': 'Liikkuminen ja kamera', Water: 'Vesi',
  'Actions and items': 'Toiminnot ja esineet', 'Building and travel': 'Rakentaminen ja matkustaminen',
  'WASD or arrows move; hold Shift to run. On touch, move the joystick farther to run; release it to stop.':
    'WASD tai nuolet liikuttavat; Shift pohjassa juokset. Kosketuksella juokset työntämällä ohjaustikkua kauemmas; vapauttaminen pysäyttää.',
  'Click the world for mouse look. Right-click to show the cursor, then right-click the world to lock it again. In construction or legacy mode, right-drag to orbit. The browser may also release the cursor with Esc. Use the wheel to zoom. On touch, drag the world to look and pinch to zoom.':
    'Klikkaa maailmaa hiirikatselua varten. Vapauta kursori oikealla painikkeella ja lukitse se uudelleen oikealla painikkeella pelialueella. Rakentamisessa tai vanhassa kameratilassa kierrä kameraa raahaamalla oikealla painikkeella. Selain voi myös vapauttaa kursorin Esc-näppäimellä. Rulla lähentää. Kosketuksella raahaa maailmaa katsoaksesi ja nipistä lähentääksesi.',
  'On the ground, double-press V or Jump quickly to lie down without jumping; move with WASD, arrows or the joystick to crawl quietly. Press again to stand. One press jumps after a short delay. A double-press in the air lies down after landing.':
    'Maassa nopea V:n tai hypyn kaksoispainallus vie makuulle hyppäämättä; ryömi hiljaa WASD:llä, nuolilla tai ohjaustikulla. Paina uudelleen noustaksesi. Yksi painallus hyppää pienen viiveen jälkeen. Kaksoispainallus ilmassa vie makuulle laskeuduttua.',
  'Wade into deep water to swim. Double-press V or Jump while swimming to dive. Move forward and aim the camera up or down to change depth. Press V or Jump underwater to surface.':
    'Kahlaa syvään veteen uidaksesi. Kaksoispaina V:tä tai hyppyä uidessa sukeltaaksesi. Liiku eteenpäin ja suuntaa kameraa ylös tai alas syvyyden muuttamiseksi. Paina veden alla V:tä tai hyppyä pintautuaksesi.',
  'Air lasts 30 active seconds underwater. When it runs out, health falls; surfacing restores air, not health.':
    'Ilmaa riittää veden alla 30 aktiivista sekuntia. Ilman loputtua terveys vähenee; pintautuminen palauttaa ilman muttei terveyttä.',
  'To heal, stay still in a roofed room you built. Rest consumes 1 food and 1 water from Pack per meal; movement or damage interrupts it.':
    'Parane pysymällä paikallasi rakentamassasi katetussa huoneessa. Lepo kuluttaa ateriaa kohti 1 ruoan ja 1 veden repusta; liike tai vahinko keskeyttää sen.',
  'Space or A gathers; E or B interacts. Space attacks nearby threats. On touch, use the weapon button to attack.':
    'Välilyönti tai A kerää; E tai B toimii kohteen kanssa. Välilyönti hyökkää lähellä olevaa uhkaa kohti. Kosketuksella hyökkää asepainikkeella.',
  'Tools selects equipment and opens Pack, terrain, paint and Remove. Keys 1–4 select fists, saw, axe and pickaxe; C throws a stone.':
    'Työkaluista valitaan varusteet ja avataan reppu, maasto, maalaus ja purku. Näppäimet 1–4 valitsevat nyrkit, sahan, kirveen ja hakun; C heittää kiven.',
  'F picks up a stone, G swaps hands, H moves it between hand and Pack, J drops it. Touch: use the matching buttons in Tools.':
    'F poimii kiven, G vaihtaa kättä, H siirtää kiven käden ja repun välillä, J pudottaa sen. Kosketuksella käytä vastaavia Työkalut-valikon painikkeita.',
  'B or Build opens construction categories, including roads and paving. Choose a category and item; Back returns to the previous level. Aim and click or use Space / A to place; R rotates, [ and ] change level. Use the on-screen controls on touch.':
    'B tai Rakentaminen avaa rakennusluokat, myös tiet ja kiveykset. Valitse luokka ja osa; Takaisin palaa edelliselle tasolle. Osoita ja klikkaa tai sijoita välilyönnillä / A:lla; R kiertää, [ ja ] vaihtavat kerrosta. Kosketuksella käytä näytön painikkeita.',
  'CHOOSE A BUILDING': 'VALITSE RAKENNELMA',
  'Select a category, then a structure to start placing it.': 'Valitse luokka ja sitten sijoitettava rakennelma.',
  BACK: 'TAKAISIN', Floors: 'Lattiat', Walls: 'Seinät', Windows: 'Ikkunat', Doors: 'Ovet',
  Roofs: 'Katot', 'Stairs and ladders': 'Portaat ja tikkaat', 'Fences and boundaries': 'Aidat ja muurit',
  Wood: 'Puu', Metal: 'Metalli', Stone: 'Kivi', Lights: 'Valot', Facilities: 'Rakennukset', Furniture: 'Kalusteet',
  Power: 'Sähkö', 'Roads and paving': 'Tiet ja kiveykset', 'Road and paving tool': 'Tie- ja kiveystyökalu',
  'Place a wood hatch at the upper level above stairs. E or B opens and closes it from nearby.':
    'Sijoita puuluukku portaiden yläpuolelle ylempään kerrokseen. E tai B avaa ja sulkee luukun sen lähellä.',
  'Rotate the ladder and hatch with R or Rotate so the hatch opens away from the ladder exit. Place a floor on the exit side. Open the hatch, stand at the ladder and press V or Jump. W/S or the joystick climbs; hold up to step onto the landing, then release before walking. Reload returns to the landing where you started.':
    'Käännä tikapuut ja luukku R:llä tai Käännä-painikkeella niin, että luukku avautuu poispäin tikkaiden poistumispuolelta. Sijoita lattia poistumispuolelle. Avaa luukku, seiso tikkaiden luona ja paina V:tä tai hyppyä. W/S tai ohjaustikku kiipeää; pidä ylös astuaksesi tasanteelle ja vapauta ennen kävelyä. Lataus palauttaa lähtötasanteelle.',
  'Wood ladder': 'Puutikapuut', 'Metal ladder': 'Metallitikapuut',
  'Wood post': 'Puupilari', 'Wood beam': 'Puupalkki', 'Metal post': 'Metallipilari', 'Metal beam': 'Metallipalkki',
  'Build a hatch above the ladder': 'Rakenna luukku tikkaiden yläpuolelle',
  'Build a floor on the ladder exit side': 'Rakenna lattia tikkaiden poistumispuolelle',
  'Ladder exit north': 'Tikkaiden poistuminen pohjoiseen', 'Ladder exit east': 'Tikkaiden poistuminen itään',
  'Ladder exit south': 'Tikkaiden poistuminen etelään', 'Ladder exit west': 'Tikkaiden poistuminen länteen',
  'Hatch hinge south': 'Luukun sarana etelässä', 'Hatch hinge west': 'Luukun sarana lännessä',
  'Hatch hinge north': 'Luukun sarana pohjoisessa', 'Hatch hinge east': 'Luukun sarana idässä',
  'Build a floor under the ladder': 'Rakenna lattia tikkaiden alle',
  'Clear the ground at this level first': 'Raivaa maa tältä tasolta ensin',
  'Open the hatch first': 'Avaa ensin luukku',
  'Ladder passage is blocked': 'Tikaskäytävä on tukossa', 'Ladder landing is blocked': 'Tikkaiden tasanne on tukossa',
  'Stand in front of the ladder': 'Seiso tikkaiden edessä', 'Free your hands before climbing': 'Vapauta kädet ennen kiipeämistä',
  'Use up or down to reach a landing': 'Saavuta tasanne liikkumalla ylös tai alas',
  'W/S or joystick up/down · reload returns to this landing': 'W/S tai ohjaustikku ylös/alas · lataus palauttaa tälle tasanteelle',
  'World saved · reload returns to the ladder landing': 'Maailma tallennettu · lataus palauttaa tikkaiden tasanteelle',
  'Climbing · W/S or joystick up/down · reload returns to starting landing': 'Kiipeäminen · W/S tai ohjaustikku ylös/alas · lataus palauttaa lähtötasanteelle',
  Climbing: 'Kiipeää', 'Grab ladder': 'Tartu tikkaisiin',
  'Tools → Remove starts persistent removal. Point at your construction and click or tap; Exit, Escape or touch B leaves removal.':
    'Työkalut → Pura käynnistää jatkuvan purkutilan. Osoita omaa rakennelmaa ja klikkaa tai napauta; Poistu, Escape tai kosketuksen B sulkee purkutilan.',
  'M or the minimap opens the atlas. E / B enters the rover. Drive with WASD / arrows or joystick; on touch hold A to accelerate and B to brake or reverse. E or the exit button leaves when stopped.':
    'M tai pienoiskartta avaa atlaksen. E / B nousee roveriin. Aja WASD:llä / nuolilla tai ohjaustikulla; kosketuksella pidä A pohjassa kiihdyttääksesi ja B jarruttaaksesi tai peruuttaaksesi. E tai poistumispainike poistuu pysähtyneestä autosta.',
  'In the atlas, drag to move and use the wheel, zoom buttons or a two-finger pinch to zoom. Select a point and confirm travel; Return goes back to the previous place. Unsafe or unavailable destinations are refused.':
    'Siirrä atlasta raahaamalla ja lähennä rullalla, zoomauspainikkeilla tai kahden sormen eleellä. Valitse paikka ja vahvista siirtyminen; Paluu vie edelliseen paikkaan. Turvattomat ja tuntemattomat kohteet hylätään.',
  'Storage holds up to 2400 resource units. Its visible supplies reflect its contents; survivors can bring gathered materials when there is room.':
    'Varastoon mahtuu enintään 2400 resurssiyksikköä. Näkyvät tavarat kuvaavat sen sisältöä; selviytyjät voivat tuoda keräämiään materiaaleja, kun tilaa on.',
  'Independent survivors following you can step onto low wood or stone floors through open doors. Closed doors block them; routes may still stall.':
    'Itsenäiset perässäsi seuraavat selviytyjät voivat nousta matalille puu- ja kivilattioille avoimista ovista. Suljetut ovet estävät kulun, ja reitti voi silti juuttua.',
  'Inside a complete home, use Tools → Home to inspect or claim it. You can give your home to a living, non-hostile survivor inside; their trust rises. Open doors and hatches leave a home exposed.':
    'Valmiin kodin sisällä Työkalut → Koti näyttää tai lunastaa kodin. Voit lahjoittaa kotisi sisällä olevalle elävälle, sovinnolliselle selviytyjälle; hänen luottamuksensa kasvaa. Avoimet ovet ja luukut jättävät kodin suojattomaksi.',
  Home: 'Koti', HOME: 'KOTI', 'Inspect home': 'Tarkasta koti', 'Close home': 'Sulje koti',
  'CLAIM HOME': 'LUNASTA KOTI', 'Owner: Unclaimed': 'Omistaja: Ei omistajaa', 'Owner: Vacant': 'Omistaja: Vapaa',
  'Shell: Closed': 'Rakenne: Suljettu', 'Shell: An exterior door or hatch is open': 'Rakenne: Ulko-ovi tai luukku on auki',
  'This home has conflicting owners': 'Kodilla on ristiriitaisia omistajia',
  'Home cannot be checked safely': 'Kotia ei voida tarkastaa turvallisesti',
  'A complete floor, walls and roof are required; door and window frames need inserts':
    'Tarvitaan kokonainen lattia, seinät ja katto; ovi- ja ikkunakarmeihin tarvitaan ovi ja lasi',
  'Give this home to a survivor inside': 'Lahjoita koti sisällä olevalle selviytyjälle',
  'Bring a survivor inside to give them this home': 'Tuo selviytyjä sisään lahjoittaaksesi kodin',
  'This survivor cannot accept the home': 'Tämä selviytyjä ei voi ottaa kotia vastaan',
  'This survivor is no longer available': 'Tämä selviytyjä ei ole enää saatavilla',
  'Home could not be changed': 'Kodin muuttaminen epäonnistui',
  'Home claimed': 'Koti lunastettu', 'Home given to survivor': 'Koti lahjoitettu selviytyjälle',
  'Home markers could not be displayed': 'Kodin omistajakylttejä ei voitu näyttää',
  'SAVE WORLD': 'TALLENNA MAAILMA', 'MAIN MENU': 'PÄÄVALIKKO', 'Auto follow': 'Kameran automaattiseuranta',
  'Pause game': 'Taukovalikko', 'Could not save language setting': 'Kieliasetuksen tallennus epäonnistui',
  Storage: 'Varasto', Interact: 'Toimi', Jump: 'Hyppää', 'Stand up': 'Nouse', 'Stand up first': 'Nouse ensin',
  'Nothing to interact with': 'Ei toimintokohdetta',
  'Drop body': 'Laske ruumis', 'Carry body': 'Kanna ruumista', 'CARRY BODY': 'KANNA RUUMISTA', 'Harvest carcass': 'Ota lihaa',
  'Body dropped': 'Ruumis laskettu maahan',
  'Body release blocked': 'Ruumiin laskeminen estyi',
  'Empty your hands first': 'Tyhjennä ensin kätesi',
  'Carrying body — interact again to drop': 'Kannat ruumista — laske se toimintopainikkeella',
  'Drop the body first': 'Laske ensin ruumis maahan',
  'Pack is full': 'Reppu on täynnä',
  'E or B harvests fresh animal carcasses into real Pack food. Bodies stay fresh for 12 game hours, rot with flies until 24 hours, then remain as skeletons until 48 hours. E or B picks up human or alien remains with empty hands; press again to release them from your shoulder. Carrying and decay persist through Continue.':
    'E tai B ottaa tuoreesta eläimen ruhosta ruokaa reppuun. Ruumiit pysyvät tuoreina 12 pelituntia, mätänevät kärpästen kanssa 24 tuntiin asti ja säilyvät luurankoina 48 tuntiin asti. E tai B nostaa ihmisen tai alienin jäänteet tyhjin käsin; paina uudelleen pudottaaksesi ne olkapäältä. Kantaminen ja maatuminen säilyvät tallennuksessa.',
  'Storage is unavailable': 'Varasto ei ole käytettävissä',
  Air: 'Ilma', Breath: 'Hengitys', Surface: 'Pintaan',
  'Resting: 1 food and 1 water per meal': 'Lepo: ateria kuluttaa 1 ruoan ja 1 veden',
  'Rest needs 1 food and 1 water in Pack': 'Lepoon tarvitaan 1 ruoka ja 1 vesi repussa',
  'Eat and drink before resting': 'Syö ja juo ennen lepäämistä',
  'Resting: healing': 'Lepää: terveys palautuu',
  'Could not restore diving state after page exit': 'Sukellustilaa ei voitu palauttaa sivulta poistumisen jälkeen',
  'Could not clear diving recovery state': 'Sukelluksen palautustilaa ei voitu tyhjentää',
  'Not enough level space to lie down': 'Ei tarpeeksi tasaista tilaa makuulle',
  'Exit the current tool first': 'Sulje nykyinen työkalu ensin',
  'Prone · press Jump or V to stand': 'Makuulla · nouse painamalla hyppyä tai V',
  'Could not read language setting': 'Kieliasetuksen lukeminen epäonnistui',
  'Camera distance': 'Kameran etäisyys', 'Rotation speed': 'Kääntymisnopeus', Smoothing: 'Pehmennys',
  'Mouse sensitivity': 'Hiiren herkkyys', 'Invert vertical look': 'Käänteinen pystykatselu',
  'Legacy right-drag': 'Vanha oikean painikkeen kamera', 'Game speed': 'Pelin nopeus',
  'Terrain distance': 'Maaston etäisyys', 'Fog start': 'Sumun alku', 'Fog end': 'Sumun loppu',
  Quality: 'Laatu', Low: 'Matala', Medium: 'Keskitaso', High: 'Korkea',
  'Mobile button size': 'Mobiilipainikkeiden koko', Normal: 'Normaali', Large: 'Suuri',
  'SHOW PERFORMANCE MONITOR': 'NÄYTÄ SUORITUSKYKY', 'SKIP INTRODUCTION': 'OHITA ALKUOPASTUS',
  'RESTART INTRODUCTION': 'ALOITA OPASTUS UUDELLEEN', 'EXIT FULLSCREEN': 'POISTU KOKORUUDUSTA',
  'TOOL HUB': 'TYÖKALUT', 'Tool hub': 'Työkalut', Tools: 'Työkalut', Pack: 'Reppu',
  'Open pack and crafting': 'Avaa reppu ja valmistus', 'Close tool hub': 'Sulje työkalut',
  'Close pack': 'Sulje reppu', 'PACK & CRAFTING': 'REPPU JA VALMISTUS', CRAFT: 'VALMISTA',
  EQUIPMENT: 'VARUSTEET', RESOURCES: 'RESURSSIT', 'MINERALS & MATERIALS': 'MINERAALIT JA MATERIAALIT',
  Backpack: 'Reppu', 'Wear backpack': 'Pue reppu', Worn: 'Päällä', 'Not worn': 'Ei päällä',
  Equip: 'Varusta', Unequip: 'Riisu', Ignite: 'Sytytä', Extinguish: 'Sammuta', Torch: 'Soihtu',
  STORAGE: 'VARASTO', 'Close storage': 'Sulje varasto', 'Pack capacity': 'Kantokapasiteetti',
  'Storage capacity': 'Varaston kapasiteetti', 'DEPOSIT ALL THAT FITS': 'TALLETA KAIKKI MAHTUVA',
  'TAKE ALL THAT FITS': 'OTA KAIKKI MAHTUVA', 'Deposit → storage · Take → Pack · one unit per press': 'Talleta → varastoon · Ota → reppuun · yksi yksikkö kerrallaan',
  'TARU PAMPULA · SURVIVOR': 'TARU PAMPULA · SELVIYTYJÄ', 'Close survivor menu': 'Sulje Tarun valikko',
  'AINO · SURVIVOR': 'AINO · SELVIYTYJÄ', 'Close Aino menu': 'Sulje Ainon valikko',
  'LEENA · SURVIVOR': 'LEENA · SELVIYTYJÄ', 'Close Leena menu': 'Sulje Leenan valikko',
  'RECRUIT LEENA': 'REKRYTOI LEENA',
  'RECRUIT AINO': 'REKRYTOI AINO', 'FOLLOW ME': 'SEURAA MINUA', 'STAY HERE': 'PYSY TÄSSÄ',
  'WORK INDEPENDENTLY': 'TYÖSKENTELE ITSENÄISESTI',
  'TILE AIMED ROOF · 2 CLAY / 1 COAL': 'TIILITÄ OSOITETTU KATTO · 2 SAVEA / 1 HIILI',
  'Roof tiled · 2 clay and 1 coal': 'Katto tiilitetty · 2 savea ja 1 hiili',
  'Aim at an existing roof': 'Osoita olemassa olevaa kattoa',
  'Roof already tiled': 'Katto on jo tiilitetty', 'Need 2 clay and 1 coal': 'Tarvitset 2 savea ja 1 hiilen',
  'Clay-tiled roof': 'Savitiilikatto',
  RECRUIT: 'REKRYTOI', 'GATHER WOOD': 'KERÄÄ PUUTA', 'GATHER STONE': 'KERÄÄ KIVEÄ', REST: 'LEPÄÄ',
  'A friendly survivor.': 'Ystävällinen selviytyjä.',
  'A friendly survivor. Recruit Taru to assign a gathering task.': 'Ystävällinen selviytyjä. Rekrytoi Taru ja anna keräystehtävä.',
  'Gather a resource · Space / A': 'Kerää resurssi · Välilyönti / A',
  'Open Pack · I / Tools → Pack': 'Avaa reppu · I / Työkalut → Reppu',
  'Gather 2 wood for a floor': 'Kerää 2 puuta lattiaa varten',
  'Build a modular floor · B / Build': 'Rakenna lattia · B / Rakentaminen',
  'Meet and recruit Taru · E / B': 'Tapaa ja rekrytoi Taru · E / B',
  'World saved': 'Maailma tallennettu', 'Save exported': 'Tallennus viety',
  'Save imported. Select Continue.': 'Tallennus tuotu. Valitse Jatka.',
  'No saved world found': 'Tallennusta ei löytynyt', 'Save is invalid or from an unsupported version': 'Tallennus on virheellinen tai sen versiota ei tueta',
  'Save file is too large': 'Tallennustiedosto on liian suuri',
  'Could not save world. Check browser storage and console.': 'Tallennus epäonnistui. Tarkista selaimen tallennustila ja konsoli.',
  'Could not export world. Check browser storage.': 'Vienti epäonnistui. Tarkista selaimen tallennustila.',
  'Could not import world. Check the file and browser storage.': 'Tuonti epäonnistui. Tarkista tiedosto ja selaimen tallennustila.',
  'Could not load local save': 'Paikallisen tallennuksen lataus epäonnistui',
  'Character assets could not be loaded; using fallback': 'Hahmon aineisto ei latautunut; käytetään varamallia',
  'Backpack art could not be loaded': 'Repun malli ei latautunut',
  'Could not save mobile button size': 'Mobiilipainikkeiden koon tallennus epäonnistui',
  'Could not open the installation prompt.': 'Asennusikkunan avaaminen epäonnistui.',
  'No safe spawn found for this seed. Try another.': 'Siemenelle ei löytynyt turvallista aloituspaikkaa. Kokeile toista.',
  'Introduction skipped': 'Alkuopastus ohitettu', 'Introduction restarted': 'Alkuopastus aloitettu uudelleen',
  'Gather a nearby resource to begin': 'Aloita keräämällä lähellä oleva resurssi',
  'Already crafted': 'Jo valmistettu', 'Not enough resources': 'Resursseja ei ole tarpeeksi',
  'Craft an axe in Pack first': 'Valmista ensin kirves repussa', 'Craft a pickaxe in Pack first': 'Valmista ensin hakku repussa',
  'Backpack equipped': 'Reppu puettu', 'Backpack unequipped': 'Reppu riisuttu', 'Torch crafted': 'Soihtu valmistettu',
  'Need 2 wood and 1 coal': 'Tarvitset 2 puuta ja 1 hiilen', 'Craft a torch first': 'Valmista ensin soihtu',
  'Equip a torch first': 'Varusta ensin soihtu', 'Torch equipped': 'Soihtu varustettu', 'Torch unequipped': 'Soihtu riisuttu',
  'Torch lit': 'Soihtu sytytetty', 'Torch extinguished': 'Soihtu sammutettu',
  'Taru joined your settlement': 'Taru liittyi asutukseesi', 'Recruit Taru first': 'Rekrytoi ensin Taru',
  'Terrain tool active': 'Maastotyökalu käytössä', 'Road tool active': 'Tietyökalu käytössä', 'Paint tool active': 'Maalaustyökalu käytössä',
  'Craft a pickaxe to mine this deposit': 'Valmista hakku tämän esiintymän kaivamiseen',
  'Select the pickaxe in Tools to mine this deposit': 'Valitse hakku Työkaluista tämän esiintymän kaivamiseen',
  'Select the starter saw in Tools to cut trees': 'Valitse aloitussaha Työkaluista puiden kaatoon',
  'Tree falling · saw the trunk when it lands': 'Puu kaatuu · sahaa runko sen laskeuduttua',
  'Move closer to Storage': 'Siirry lähemmäs varastoa', 'Pack full or no stored resources': 'Reppu on täynnä tai varastossa ei ole resursseja',
  'Storage full or nothing to deposit': 'Varasto on täynnä tai talletettavaa ei ole',
  'Your starter saw is in Tools. Select it to fell trees and saw trunks; gather the cut wood separately. Craft and select a pickaxe in Tools to mine hard deposits.':
    'Aloitussaha löytyy Työkaluista. Valitse saha puiden kaatoon ja runkojen sahaukseen; kerää pöllit erikseen. Valmista hakku ja valitse se Työkaluista kovien esiintymien kaivamiseen.',
  'On iPhone or iPad, use Share → Add to Home Screen for the best full-screen experience.': 'iPhonella ja iPadilla valitse Jaa → Lisää Koti-valikkoon kokoruudun käyttöä varten.',
  SURVIVAL: 'SELVIYTYMINEN', Eat: 'Syö', Drink: 'Juo', Distil: 'Tislaa', '1 wood · shore': '1 puu · ranta',
  'Eat food': 'Syö ruokaa', 'Drink water': 'Juo vettä', 'Hunger and thirst': 'Nälkä ja jano',
  'Distil water at the shore using one wood': 'Tislaa vettä rannalla yhdellä puulla',
  'No food in Pack': 'Repussa ei ole ruokaa', 'No water in Pack': 'Repussa ei ole vettä',
  'Not hungry': 'Ei ole nälkä', 'Not thirsty': 'Ei ole jano', 'Food eaten': 'Ruokaa syöty', 'Water drunk': 'Vettä juotu',
  'Need 1 wood to distil water': 'Veden tislaamiseen tarvitaan 1 puu',
  'Move close to water to distil': 'Siirry veden lähelle tislaamaan',
  'Distilled 1 water using 1 wood': 'Tislattu 1 vesi käyttäen 1 puuta',
  'There is an old service station near camp. I can gather wood and stone for Storage; take them to the station with its repair part.':
    'Leirin lähellä on vanha huoltopiste. Voin kerätä puuta ja kiveä varastoon; vie ne ja korjausosa huoltopisteelle.',
  'You have the repair part. I can gather wood and stone for Storage; take 4 wood and 2 stone to the station.':
    'Sinulla on korjausosa. Voin kerätä puuta ja kiveä varastoon; vie 4 puuta ja 2 kiveä huoltopisteelle.',
  'The water point is working. Its supply is limited, so we should also gather food and water.':
    'Vesipiste toimii. Vettä on rajallisesti, joten meidän kannattaa kerätä myös ruokaa ja vettä.',
  'OLD SERVICE STATION': 'VANHA HUOLTOPISTE', 'Service station': 'Huoltopiste',
  'Close service station': 'Sulje huoltopiste', 'TAKE REPAIR PART': 'OTA KORJAUSOSA',
  'TAKE FOOD': 'OTA RUOKAA', 'TAKE WATER SUPPLY': 'OTA VESIVARASTO',
  'REPAIR WATER POINT · 4 WOOD + 2 STONE': 'KORJAA VESIPISTE · 4 PUUTA + 2 KIVEÄ',
  'DRAW WATER': 'OTA VETTÄ', "READ THE CREW'S NOTE": 'LUE HENKILÖKUNNAN MUISTIINPANO',
  'The last crew closed the water valve before leaving. The forest returned before they did.':
    'Viimeinen työryhmä sulki vesiventtiilin lähtiessään. Metsä palasi ennen heitä.',
  'Pack full · The repair part stays here': 'Reppu täynnä · Korjausosa jää tänne',
  'Repair part already taken': 'Korjausosa on jo otettu', 'Repair part taken': 'Korjausosa otettu',
  'Pack full · Supplies stay here': 'Reppu täynnä · Tarvikkeet jäävät tänne',
  'Repair the water point first': 'Korjaa vesipiste ensin', 'No supplies left': 'Tarvikkeet loppuivat',
  'Food taken': 'Ruokaa otettu', 'Water taken': 'Vettä otettu',
  'Find the repair part first': 'Etsi ensin korjausosa', 'Need 4 wood and 2 stone': 'Tarvitaan 4 puuta ja 2 kiveä',
  'Water point already repaired': 'Vesipiste on jo korjattu', 'Water point repaired': 'Vesipiste korjattu',
  'Old service station discovered': 'Vanha huoltopiste löytyi',
  'The service station ground is protected': 'Huoltopisteen maasto on suojattu',
  'Too close to the service station': 'Liian lähellä huoltopistettä',
  'No safe service station site found in this world': 'Maailmasta ei löytynyt turvallista huoltopisteen paikkaa',
  'No safe site found for Aino': 'Ainolle ei löytynyt turvallista paikkaa',
  'No safe site found for Leena': 'Leenalle ei löytynyt turvallista paikkaa',
  'Some survivors are waiting for a safe site': 'Osa selviytyjistä odottaa turvallista paikkaa',
  'Inspect a survivor with E or B to see their fullness and hydration. Thirsty survivors can drink water from Storage; they use real stored water.':
    'Tarkasta selviytyjä E- tai B-painikkeella nähdäksesi kylläisyyden ja nesteytyksen. Janoiset selviytyjät voivat juoda varastosta oikeaa varastoitua vettä.',
  'Inspect a survivor with E or B to see their fullness, hydration and carried food. Hungry survivors can gather and eat nearby berry bushes. Thirsty survivors can drink water from Storage; they use real stored water or station supplies.':
    'Tarkasta selviytyjä E- tai B-painikkeella nähdäksesi kylläisyyden, nesteytyksen ja mukana olevan ruoan. Nälkäiset selviytyjät voivat kerätä ja syödä lähellä olevia marjapensaita. Janoiset selviytyjät voivat juoda varastosta oikeaa varastoitua vettä tai käyttää aseman vesivaroja.',
  'Inspect a survivor with E or B to see their health, fullness, hydration and carried supplies. Give water from your Pack for them to carry and drink. Hungry survivors can gather and eat nearby berry bushes. Thirsty survivors can drink water from Storage or station supplies; they use real water. At the shore they can distil water using Storage wood.':
    'Tarkasta selviytyjä E- tai B-painikkeella nähdäksesi terveyden, kylläisyyden, nesteytyksen ja mukana olevat tarvikkeet. Anna repustasi vettä, jota selviytyjä voi kantaa ja juoda. Nälkäiset selviytyjät voivat kerätä ja syödä lähellä olevia marjapensaita. Janoiset selviytyjät voivat juoda varastosta tai aseman vesivaroista oikeaa vettä. Rannalla he voivat tislata vettä varaston puulla.',
  'GIVE WATER': 'ANNA VETTÄ', 'TAKE WATER': 'OTA VETTÄ',
  'GIVE 1 WOOD': 'ANNA 1 PUU', 'GIVE 1 STONE': 'ANNA 1 KIVI', 'GIVE 1 GLASS': 'ANNA 1 LASI',
  'MAKE SAW · 2 WOOD + 2 IRON': 'TEE SAHA · 2 PUUTA + 2 RAUTAA',
  'Building supply given to survivor': 'Rakennustarvike annettu selviytyjälle',
  'Shared supplies': 'Yhteiset tarvikkeet',
  'Invalid supply amount': 'Virheellinen tarvike-erä',
  'Survivor cannot receive supplies now': 'Selviytyjä ei voi vastaanottaa tarvikkeita nyt',
  'Survivor already has a saw': 'Selviytyjällä on jo saha',
  'Survivor building pack is full (6 units)': 'Selviytyjän rakennusreppu on täynnä (6 yksikköä)',
  'Move closer to the survivor': 'Siirry lähemmäs selviytyjää',
  'A wall or obstacle blocks the handover': 'Seinä tai este estää luovutuksen',
  'Prepared: normally seeks food and water below 60': 'Ennakoiva: etsii yleensä ruokaa ja vettä alle 60:n',
  'Patient: normally seeks food and water below 50': 'Kärsivällinen: etsii yleensä ruokaa ja vettä alle 50:n',
  'Newly generated survivors have individual names, looks and needs priorities. Existing survivors keep their saved identities.':
    'Uusilla luoduilla selviytyjillä on yksilölliset nimet, ulkonäkö ja tarpeiden tärkeysjärjestys. Nykyiset selviytyjät säilyttävät tallennetut identiteettinsä.',
  'Water given to survivor': 'Vettä annettu selviytyjälle',
  'Survivor water recovered': 'Selviytyjän vesi otettu',
  'Aino is resting': 'Aino lepää', 'Aino is waiting': 'Aino odottaa', 'Aino is exploring': 'Aino tutkii ympäristöä', 'Aino is fleeing': 'Aino pakenee',
  'Aino is gathering stone': 'Aino kerää kiveä', 'Aino is carrying stone to storage': 'Aino kuljettaa kiveä varastoon',
  'Aino is looking for food': 'Aino etsii ruokaa', 'Aino is looking for water': 'Aino etsii vettä',
  'Aino is following you': 'Aino seuraa sinua', 'Aino is too hungry to join': 'Aino on liian nälkäinen liittyäkseen',
  'Aino joined your settlement': 'Aino liittyi asutukseesi',
  'Aino remembers your attack': 'Aino muistaa hyökkäyksesi',
  'Aino remembers your attack and refuses to join': 'Aino muistaa hyökkäyksesi eikä suostu liittymään',
  'Aino is defending herself': 'Aino puolustautuu',
  'An alien attacked Aino': 'Alien hyökkäsi Ainon kimppuun',
  'An alien attacked Leena': 'Alien hyökkäsi Leenan kimppuun',
  'Aino has died': 'Aino on kuollut',
  "TAKE AINO'S STONE": 'OTA AINON KIVET', "Aino's stone recovered": 'Ainon kivet otettu',
  "TAKE AINO'S FOOD": 'OTA AINON RUOKA', "Aino's food recovered": 'Ainon ruoka otettu',
  'Leena is resting': 'Leena lepää', 'Leena is waiting': 'Leena odottaa', 'Leena is exploring': 'Leena tutkii ympäristöä', 'Leena is fleeing': 'Leena pakenee',
  'Leena is gathering stone': 'Leena kerää kiveä', 'Leena is carrying stone to storage': 'Leena kuljettaa kiveä varastoon',
  'Leena is looking for food': 'Leena etsii ruokaa', 'Leena is looking for water': 'Leena etsii vettä',
  'Leena is following you': 'Leena seuraa sinua',
  'Leena is too hungry to join': 'Leena on liian nälkäinen liittyäkseen', 'Leena joined your settlement': 'Leena liittyi asutukseesi',
  'Leena remembers your attack': 'Leena muistaa hyökkäyksesi',
  'Leena remembers your attack and refuses to join': 'Leena muistaa hyökkäyksesi eikä suostu liittymään',
  'Leena is defending herself': 'Leena puolustautuu', 'Leena has died': 'Leena on kuollut',
  "TAKE LEENA'S STONE": 'OTA LEENAN KIVET', "Leena's stone recovered": 'Leenan kivet otettu',
  "TAKE LEENA'S FOOD": 'OTA LEENAN RUOKA', "Leena's food recovered": 'Leenan ruoka otettu',
  'You were rescued and returned to camp': 'Sinut pelastettiin ja palautettiin leiriin',
  'REMOVE MODE': 'PURKUTILA', Remove: 'Pura',
  'Removal tool': 'Purkutyökalu', 'Toggle removal mode': 'Kytke purkutila',
  'Exit removal mode': 'Poistu purkutilasta', EXIT: 'POISTU', Exit: 'Poistu',
  'Aim at your construction': 'Osoita omaa rakennelmaasi',
  'Click or tap to remove · Drag to orbit': 'Pura klikkaamalla tai napauttamalla · Raahaa kameraa',
  'Click or tap to remove': 'Pura klikkaamalla tai napauttamalla',
  'REMOVE MODE · Point and click · Right-drag camera · Esc exits': 'PURKUTILA · Osoita ja klikkaa · Raahaa kameraa oikealla painikkeella · Esc poistuu',
  'Removal mode active': 'Purkutila käytössä',
  'Removed; materials returned': 'Purettu; materiaalit palautettu',
  'Removed; no materials returned': 'Purettu; ei palautettavia materiaaleja',
  'Road removed; graded ground remains': 'Tie purettu; tasattu maasto jää paikalleen',
  'Remove the door before its frame': 'Pura ovi ennen sen karmia',
  'Remove the glass before its frame': 'Pura lasi ennen sen karmia',
  'Empty Storage before removing it': 'Tyhjennä varasto ennen purkamista',
  'Wait for smelting to finish before removal': 'Odota sulatuksen valmistumista ennen purkamista',
  'Drain the battery before removing it': 'Tyhjennä akku ennen purkamista',
  'Free space in Pack for returned materials': 'Tee reppuun tilaa palautettaville materiaaleille',
  'Room is too large to check its automatic roofs': 'Huone on liian suuri automaattikattojen tarkistamiseen',
  'Construction no longer exists': 'Rakennelmaa ei enää ole',
  'Cannot remove this piece': 'Tätä osaa ei voi purkaa',
  'Cannot verify structural support': 'Rakenteen tukea ei voida varmistaa',
  'Build supports before placing this floor': 'Rakenna tuet ennen lattian sijoittamista',
  'Build supported posts at both ends of the beam': 'Rakenna tuetut pilarit palkin molempiin päihin',
  'Build a supported floor or post below this post': 'Rakenna tuettu lattia tai pilari tämän pilarin alle',
  'Remove supported posts before this piece': 'Poista tuetut pilarit ennen tätä osaa',
  'Remove supported beams before this piece': 'Poista tuetut palkit ennen tätä osaa',
  'Build a supported floor before placing this wall': 'Rakenna tuettu lattia ennen seinän sijoittamista',
  'Remove supported walls before this piece': 'Pura tuetut seinät ennen tätä osaa',
  'Build a supported floor before placing this edge': 'Rakenna tuettu lattia ennen kaiteen tai aidan sijoittamista',
  'Remove supported edges before this piece': 'Pura tuetut kaiteet ja aidat ennen tätä osaa',
  'Cannot undo terrain under construction': 'Maaston muokkausta ei voi kumota rakennelman alla',
  'Cannot dig under construction': 'Rakennelman alla ei voi kaivaa',
  'Remove the ladder before its supporting floor': 'Pura tikkaat ennen niitä tukevaa lattiaa',
  'Build a floor under the stairs': 'Rakenna lattia portaiden alle',
  'Remove the stairs before their supporting floor': 'Pura portaat ennen niitä tukevaa lattiaa',
  'Remove supported floors before this piece': 'Pura tuetut lattiat ennen tätä osaa',
  'Rover travel unavailable: collision data could not be verified': 'Roverin siirto ei onnistu: törmäystietoja ei voitu varmistaa',
  'No safe landing found for the rover': 'Roverille ei löytynyt turvallista paikkaa',
  'Map travel complete; rover remains in place because collision data could not be verified': 'Karttasiirtymä valmis; rover jäi paikalleen, koska törmäystietoja ei voitu varmistaa',
  'Map travel complete; no safe rover location, rover remains at its previous position': 'Karttasiirtymä valmis; roverille ei löytynyt turvallista paikkaa, joten se jäi aiempaan paikkaansa',
  'Wood floor': 'Puulattia', 'Wood wall': 'Puuseinä', 'Door frame': 'Oven karmi',
  'Stone floor': 'Kivilattia', 'Stone wall': 'Kiviseinä', 'Wood half wall': 'Puinen puoliseinä', 'Porch railing': 'Kuistikaide',
  'Low wood fence': 'Matala puuaita', 'Tall wood fence': 'Korkea puuaita',
  'Low metal fence': 'Matala metalliaita', 'Tall metal fence': 'Korkea metalliaita',
  'Wood gate': 'Puuportti', 'Metal gate': 'Metalliportti',
  'Metal door': 'Metalliovi',
  'Reinforced window': 'Vahvistettu ikkuna',
  'Wood table': 'Puupöytä', 'Wood bench': 'Puupenkki',
  'Build a floor under the furniture': 'Rakenna lattia kalusteen alle',
  'Remove furniture before its supporting floor': 'Pura kaluste ennen sitä tukevaa lattiaa',
  'Low stone boundary': 'Matala kivimuuri', 'Tall stone boundary': 'Korkea kivimuuri',
  'Need 2 iron ingots': 'Tarvitset 2 rautaharkkoa', 'Need 4 iron ingots': 'Tarvitset 4 rautaharkkoa',
  'Ready to place': 'Valmis sijoitettavaksi', 'Point at the terrain': 'Osoita maastoa',
  'Level the ground before building the fence': 'Tasoita maa ennen aidan rakentamista',
  'PAVING · 4 STONE': 'PIHAKIVEYS · 4 KIVEÄ', 'Paving road': 'Pihakiveys',
  'paving road placed': 'Pihakiveys sijoitettu',
  'Level the ground beside the wall first': 'Tasoita ensin seinän viereinen maa',
  'Clear natural obstacles before paving': 'Poista luonnonesteet ennen pihakiveystä',
  'Paving collision area unavailable': 'Pihakiveyksen törmäysaluetta ei voi tarkistaa',
  'Remove paving before building here': 'Pura pihakiveys ennen rakentamista',
  'Wood door': 'Puuovi', 'Window frame': 'Ikkunan karmi', 'Glass window': 'Lasi-ikkuna',
  'Wood roof': 'Puukatto', 'Wood stairs': 'Puuportaat', 'Wood hatch': 'Puuluukku', Shelter: 'Suoja',
  'Hatch opened': 'Luukku avattu', 'Hatch closed': 'Luukku suljettu', 'Step clear of the hatch first': 'Siirry ensin pois luukun tieltä',
  'Someone is in the doorway': 'Joku on oven tiellä',
  'Keep the door swing clear': 'Pidä oven liikealue vapaana',
  'Open hatch': 'Avaa luukku', 'Close hatch': 'Sulje luukku',
  'Open gate': 'Avaa portti', 'Close gate': 'Sulje portti',
  'Gate opened': 'Portti avattu', 'Gate closed': 'Portti suljettu',
  'Keep the gate swing clear': 'Pidä portin liikealue vapaana',
  'Cannot verify gate clearance': 'Portin liikealueen turvallisuutta ei voida tarkistaa',
  'Cannot verify door clearance': 'Oviaukon turvallisuutta ei voida tarkistaa',
  Lamp: 'Lamppu', Generator: 'Generaattori', 'Wind Turbine': 'Tuulivoimala',
  Battery: 'Akku', 'Cable post': 'Kaapelipylväs', Smelter: 'Sulatto',
  'Wooden Torch Post': 'Puinen soihtupylväs', 'Dirt road': 'Maantie',
  'Gravel road': 'Soratie', 'Stone road': 'Kivitie',
  'Pick stone': 'Poimi kivi', 'Swap hand': 'Vaihda kättä', 'Hand / Pack': 'Käsi / Reppu', 'Drop stone': 'Pudota kivi',
  'Pick up nearby stone': 'Poimi lähellä oleva kivi', 'Switch stone hand': 'Vaihda kiven käsi',
  'Move stone between hand and pack': 'Siirrä kivi käden ja repun välillä', 'Drop held stone': 'Pudota kädessä oleva kivi',
  'Stone within reach · F pick up · H take from Pack': 'Kivi ulottuvilla · F poimi · H ota repusta',
  'No stone within reach · H take from Pack': 'Ei kiveä ulottuvilla · H ota repusta',
  'Move or put away the stone before equipping a tool': 'Siirrä tai pane kivi pois ennen työkalun varustamista',
  'Move or put away the stone before crafting a tool': 'Siirrä tai pane kivi pois ennen työkalun valmistamista',
  'Move or put away the stone before building': 'Siirrä tai pane kivi pois ennen rakentamista',
  'Move or put away the stone before equipping the torch': 'Siirrä tai pane kivi pois ennen soihdun varustamista',
  'Move or put away the stone before throwing': 'Siirrä tai pane kivi pois ennen heittämistä',
  'Put away or drop the held stone first': 'Pane kädessä oleva kivi pois tai pudota se ensin',
  'Both hands are occupied; put away a tool or torch': 'Molemmat kädet ovat täynnä; pane työkalu tai soihtu pois',
  'Move closer to a stone': 'Siirry lähemmäs kiveä',
  'The stone is no longer available': 'Kivi ei ole enää saatavilla', 'Pick up a stone first': 'Poimi ensin kivi',
  'Left hand holds the torch': 'Vasemmassa kädessä on soihtu', 'Right hand holds a tool': 'Oikeassa kädessä on työkalu',
  'Stone placed in Pack': 'Kivi pantu reppuun', 'No stone in Pack': 'Repussa ei ole kiveä',
  'Too many dropped stones; pick some up first': 'Pudotettuja kiviä on liikaa; poimi niitä ensin',
  'Stone dropped': 'Kivi pudotettu',
};
const fragments: Record<string, string> = {
  'Game version:': 'Peliversio:', 'Moon texture:': 'Kuun tekstuuri:', 'Squirrel model:': 'Oravan malli:',
  'Wolf model:': 'Suden malli:', 'Bear model:': 'Karhun malli:', 'Palm model:': 'Palmun malli:',
  'No Storage has room for my delivery. I will keep it and deliver when space is available.': 'Tavarani eivät mahdu mihinkään varastoon. Säilytän ne ja toimitan, kun tilaa vapautuu.',
  'Storage has room for my delivery.': 'Varastossa on tilaa toimitukselleni.', 'Build storage for deliveries.': 'Rakenna varasto toimituksia varten.',
  'Over capacity: deposit resources': 'Ylikapasiteetti: talleta resursseja', 'or equip backpack': 'tai pue reppu',
  'to collect more': 'voidaksesi kerätä lisää', 'Tools and equipment use no space.': 'Työkalut ja varusteet eivät vie tilaa.',
  'Deposit resources in Storage.': 'Talleta resursseja varastoon.', 'Deposit resources in Storage or equip backpack.': 'Talleta resursseja varastoon tai pue reppu.',
  'Carry 40 units or fewer.': 'Kanna enintään 40 yksikköä.', 'Cannot remove backpack': 'Reppua ei voi riisua',
  'Carrying limit:': 'Kantokapasiteetti:', 'resource units': 'resurssiyksikköä', 'units': 'yksikköä',
  'Pack full': 'Reppu täynnä', 'free units': 'vapaata yksikköä', 'Need': 'Tarvitset',
  'Assigned:': 'Tehtävä:', 'Carrying': 'Kannan', 'Backpack:': 'Reppu:', 'Torch:': 'Soihtu:',
  'not worn': 'ei päällä', 'worn': 'päällä', 'not crafted': 'ei valmistettu', 'unequipped': 'ei varustettu',
  'equipped and burning': 'varustettu ja palava', 'equipped and extinguished': 'varustettu ja sammutettu',
  'Deposit one': 'Talleta yksi', 'Take one': 'Ota yksi', 'Deposited': 'Talletettu', 'Taken': 'Otettu',
  'Pack': 'Reppu', 'Storage': 'Varasto', 'Stored': 'Varastossa', 'Tools:': 'Työkalut:',
  'selected': 'valittu', 'crafted': 'valmistettu', 'Craft': 'Valmista', 'craft in Pack first': 'valmista ensin repussa',
  'Sawing tree': 'Sahataan puuta', 'Sawing trunk': 'Sahataan runkoa', 'Trunk cut · collect': 'Runko sahattu · kerää', 'left': 'jäljellä',
  'Open tools,': 'Avaa työkalut,', 'of': '/', 'and': 'ja',
};
const dynamic = /^(Pack |Storage |Tools:|Backpack:|Torch:|Assigned:|Open tools,|Craft |Axe,|Pickaxe,|Stones |Deposit one |Take one |Deposited |Taken |Cannot remove backpack|Sawing |Trunk cut |[+]\d+ wood |(?:axe|pickaxe|fists|stick|saw|stones|Throwing stones) (?:selected|crafted)|(?:Moon texture|Squirrel model|Wolf model|Bear model|Palm model|Game version):)/;
const replacements = Object.entries({ ...fragments, ...words }).sort((a, b) => b[0].length - a[0].length)
  .map(([from, to]) => [new RegExp(`(?<![A-Za-z])${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'gi'), to] as const);

export function translate(message: string, language: Language): string {
  if (language === 'en') return message;
  const harvested = /^Harvested (\d+) food$/.exec(message);
  if (harvested) return `Otettu ${harvested[1]} ruokaa`;
  const corpseKill = /^(.+) defeated — interact with the fresh carcass to harvest$/.exec(message);
  if (corpseKill) {
    const species: Record<string, string> = { deer: 'Peura', rabbit: 'Jänis', sheep: 'Lammas', cow: 'Lehmä',
      horse: 'Hevonen', wolf: 'Susi', fox: 'Kettu', bear: 'Karhu', squirrel: 'Orava', bird: 'Lintu',
      snake: 'Käärme', reindeer: 'Poro', moose: 'Hirvi' };
    return `${species[corpseKill[1]] ?? corpseKill[1]} kaadettu — ota lihaa tuoreesta ruhosta toimintopainikkeella`;
  }
  for (const action of ['Drop body', 'Carry body', 'Harvest carcass']) {
    if (message.includes(`E ${action}`)) return message.replace(`E ${action}`, `E ${text[action].toLowerCase()}`);
  }
  const buildingHome = /^(.+) is building a home$/.exec(message);
  if (buildingHome) return `${buildingHome[1]} rakentaa kotia`;
  const seekingShelter = /^(.+) is seeking shelter$/.exec(message);
  if (seekingShelter) return `${seekingShelter[1]} hakeutuu suojaan`;
  const wanderer = /\b(?:Wanderer|WANDERER) ([1-9]\d*)\b/.exec(message);
  if (wanderer) {
    const number = wanderer[1];
    return translate(message.replaceAll(`Wanderer ${number}`, 'Leena')
      .replaceAll(`WANDERER ${number}`, 'LEENA').replaceAll('defending themself', 'defending herself'), language)
      .replaceAll('Leenan', `Vaeltajan ${number}`).replaceAll('LEENAN', `VAELTAJAN ${number}`)
      .replaceAll('Leena', `Vaeltaja ${number}`).replaceAll('LEENA', `VAELTAJA ${number}`);
  }
  for (const [name, genitive] of [['Sini', 'Sinin'], ['Kaisa', 'Kaisan'], ['Elias', 'Eliaksen'],
    ['Maija', 'Maijan'], ['Onni', 'Onnin'], ['Helmi', 'Helmin'], ['Ville', 'Villen'], ['Aava', 'Aavan']] as const) {
    if (message.includes(name) || message.includes(name.toUpperCase())) {
      return translate(message.replaceAll(name, 'Leena').replaceAll(name.toUpperCase(), 'LEENA')
        .replaceAll('defending themself', 'defending herself'), language)
        .replaceAll('Leenan', genitive).replaceAll('LEENAN', genitive.toUpperCase())
        .replaceAll('Leena', name).replaceAll('LEENA', name.toUpperCase());
    }
  }
  const closeWorker = /^Close (\p{L}[\p{L}\p{M}'-]{0,23}) menu$/u.exec(message);
  if (closeWorker && closeWorker[1] !== 'Aino' && closeWorker[1] !== 'Leena') return `Sulje valikko (${closeWorker[1]})`;
  const takeWorker = /^TAKE (\p{L}[\p{L}\p{M}'-]{0,23})'S (STONE|FOOD)$/u.exec(message);
  if (takeWorker && takeWorker[1] !== 'AINO' && takeWorker[1] !== 'LEENA') {
    return `OTA ${takeWorker[2] === 'STONE' ? 'KIVET' : 'RUOKA'} · ${takeWorker[1]}`;
  }
  const recoveredWorker = /^(\p{L}[\p{L}\p{M}'-]{0,23})'s (stone|food) recovered$/u.exec(message);
  if (recoveredWorker && recoveredWorker[1] !== 'Aino' && recoveredWorker[1] !== 'Leena') {
    return `${recoveredWorker[1]}: ${recoveredWorker[2] === 'stone' ? 'kivet' : 'ruoka'} otettu`;
  }
  const attackedWorker = /^An alien attacked (\p{L}[\p{L}\p{M}'-]{0,23})$/u.exec(message);
  if (attackedWorker && attackedWorker[1] !== 'Aino' && attackedWorker[1] !== 'Leena') {
    return `Alien hyökkäsi: ${attackedWorker[1]}`;
  }
  const predatorAttackedWorker = /^A predator attacked (\p{L}[\p{L}\p{M}'-]{0,23})$/u.exec(message);
  if (predatorAttackedWorker) return `Petoeläin hyökkäsi: ${predatorAttackedWorker[1]}`;
  const generatedWorker = /^(\p{L}[\p{L}\p{M}'-]{0,23}) · (?:resting|waiting|gathering|delivering|eating|drinking|scouting|following|fleeing) · fullness /u.exec(message)
    ?? /^(\p{L}[\p{L}\p{M}'-]{0,23}) (?:is resting|is waiting|is exploring|is gathering stone|is carrying stone to storage|is looking for food|is looking for water|is following you|is fleeing|is too hungry to join|joined your settlement|remembers your attack(?: and refuses to join)?|is defending (?:themself|herself)|has died)$/u.exec(message)
    ?? /^(\p{L}[\p{L}\p{M}'-]{0,23}) · SURVIVOR$/u.exec(message)
    ?? /^RECRUIT (\p{L}[\p{L}\p{M}'-]{0,23})$/u.exec(message);
  if (generatedWorker && !['Aino', 'Leena', 'AINO', 'LEENA'].includes(generatedWorker[1])) {
    const name = generatedWorker[1];
    const proxy = name === name.toUpperCase() ? 'LEENA' : 'Leena';
    return translate(message.replace(name, proxy).replace('defending themself', 'defending herself'), language)
      .replaceAll(proxy, name);
  }
  const value = message.trim();
  const trust = /^Trust: (\d+)$/.exec(value);
  if (trust) return message.replace(value, `Luottamus: ${trust[1]}`);
  const owner = /^Owner: (.+)$/.exec(value);
  if (owner && owner[1] !== 'Unclaimed' && owner[1] !== 'Vacant') {
    return message.replace(value, `Omistaja: ${owner[1]}`);
  }
  const gift = /^GIVE HOME TO (.+)$/.exec(value);
  if (gift) return message.replace(value, `LAHJOITA KOTI · ${gift[1]}`);
  const placement = /^(.+) · ((?:\d+ (?:wood|stone|glass|iron ingots))(?: \/ \d+ (?:wood|stone|glass|iron ingots))*)$/.exec(value);
  if (placement) {
    const name = text[placement[1]] ?? placement[1];
    const costs = placement[2].replace(/(\d+) (wood|stone|glass|iron ingots)/g, (_, amount: string, resource: string) =>
      `${amount} ${{ wood: 'puuta', stone: 'kiveä', glass: 'lasia', 'iron ingots': 'rautaharkkoa' }[resource]}`);
    return message.replace(value, `${name} · ${costs}`);
  }
  const buildCost = /^(\d+) (wood|stone|glass|iron ingots)$/.exec(value);
  if (buildCost) return message.replace(value, `${buildCost[1]} ${{ wood: 'puuta', stone: 'kiveä', glass: 'lasia', 'iron ingots': 'rautaharkkoa' }[buildCost[2]]}`);
  const needs = /^Fullness (\d+)% · Hydration (\d+)%$/.exec(value);
  if (needs) return message.replace(value, `Kylläisyys ${needs[1]} % · Nesteytys ${needs[2]} %`);
  const worker = /^(Aino|Leena) · (resting|waiting|gathering|delivering|eating|drinking|scouting|following|fleeing) · fullness (\d+) · hydration (\d+) · stone (\d+)(?: · food (\d+))?(?: · water (\d+))?(?: · health (\d+))?$/.exec(value);
  if (worker) {
    const activity: Record<string, string> = { resting: 'lepää', waiting: 'odottaa', gathering: 'kerää kiveä',
      delivering: 'kuljettaa kiveä', eating: 'syö', drinking: 'juo', scouting: 'tutkii ympäristöä', following: 'seuraa sinua', fleeing: 'pakenee' };
    return message.replace(value, `${worker[1]} · ${activity[worker[2]]} · kylläisyys ${worker[3]} · nesteytys ${worker[4]} · kivi ${worker[5]}${worker[6] === undefined ? '' : ` · ruoka ${worker[6]}`}${worker[7] === undefined ? '' : ` · vesi ${worker[7]}`}${worker[8] === undefined ? '' : ` · terveys ${worker[8]}`}`);
  }
  const leena = /^Leena · (resting|waiting|gathering|delivering|eating|scouting|following) · fullness (\d+) · stone (\d+)$/.exec(value);
  if (leena) {
    const activity: Record<string, string> = { resting: 'lepää', waiting: 'odottaa', gathering: 'kerää kiveä',
      delivering: 'kuljettaa kiveä', eating: 'syö', scouting: 'tutkii ympäristöä', following: 'seuraa sinua' };
    return message.replace(value, `Leena · ${activity[leena[1]]} · kylläisyys ${leena[2]} · kivi ${leena[3]}`);
  }
  if (value.includes('E Service station')) return message.replace('E Service station', 'E huoltopiste');
  const hand = (side: string) => side === 'left' ? 'vasemmassa' : 'oikeassa';
  const held = /^Stone in (left|right) hand · G swap · H pack · J drop$/.exec(value);
  if (held) return message.replace(value, `Kivi ${hand(held[1])} kädessä · G vaihda · H reppuun · J pudota`);
  const moved = /^Stone (picked up in|moved to|taken from Pack into) (left|right) hand$/.exec(value);
  if (moved) {
    const action = moved[1] === 'picked up in' ? 'Kivi poimittu' : moved[1] === 'moved to' ? 'Kivi siirretty' : 'Kivi otettu repusta';
    return message.replace(value, `${action} ${hand(moved[2])} kädessä`);
  }
  const station = /^(Water point repaired|Repair part carried · bring 4 wood and 2 stone|Find the repair part · bring 4 wood and 2 stone)\. Food (\d+) · Water supply (\d+) · Pump water (\d+)$/.exec(value);
  if (station) {
    const state = station[1] === 'Water point repaired' ? 'Vesipiste korjattu'
      : station[1].startsWith('Repair part') ? 'Korjausosa mukana · tuo 4 puuta ja 2 kiveä'
        : 'Etsi korjausosa · tuo 4 puuta ja 2 kiveä';
    return message.replace(value, `${state}. Ruokaa ${station[2]} · Vesivarasto ${station[3]} · Pumpun vettä ${station[4]}`);
  }
  const cost = /^Craft (axe|pickaxe|torch), (\d+) wood and (\d+) (stone|coal)$/.exec(value);
  if (cost) return message.replace(value, `Valmista ${words[cost[1]]}, ${cost[2]} puuta ja ${cost[3]} ${cost[4] === 'stone' ? 'kiveä' : 'hiiltä'}`);
  let result = text[value] ?? words[value.toLowerCase()];
  if (!result && dynamic.test(value)) {
    result = value.replace(/^Assigned: (wood|stone|idle)\./, (_, job: string) =>
      `Tehtävä: ${job === 'wood' ? 'puun keruu' : job === 'stone' ? 'kiven keruu' : 'lepo'}.`)
      .replace(/Carrying (\d+) (wood|stone)\./, (_, amount: string, resource: string) =>
        `Kannan ${amount} ${resource === 'wood' ? 'puuta' : 'kiveä'}.`);
    for (const [pattern, to] of replacements) result = result.replace(pattern, to);
  }
  return result ? message.replace(value, result) : message;
}

export function installLanguageSelection(root: HTMLElement, notify: (message: string) => void) {
  let language: Language = 'en';
  try { language = localStorage.getItem('new-dawn-language') === 'fi' ? 'fi' : 'en'; }
  catch (error) {
    console.error('Could not read language setting', error);
    queueMicrotask(() => notify('Could not read language setting'));
  }
  const scope = '#menu .menu-card, #pausePanel, #pauseButton, #controlsGuide, #toolHub, #toolHubButton, #removeToolbar, #roadToolbar, #buildPanel, #placementToolbar, #roofConfirm, #craftPanel, #storagePanel, #stationPanel, #npcPanel, #ainoPanel, #residencePanel, #atlasPanel, #actionB, #jumpButton, #objectiveText, #controlsHint, #toast, #panelNotification, #packHud, #needsHud, #airVital, #restStatus';
  const originals = new WeakMap<Node, { base: string; shown: string }>();
  const attributes = new WeakMap<Element, Map<string, { base: string; shown: string }>>();
  const selectors: HTMLSelectElement[] = [];
  for (const host of [root.querySelector('#menu .menu-card'), root.querySelector('#pausePanel')]) {
    if (!host) throw new Error('Missing language settings host');
    const label = document.createElement('label');
    label.className = 'setting';
    label.append(document.createTextNode('Language '));
    const select = document.createElement('select');
    select.dataset.language = '';
    select.setAttribute('aria-label', 'Language');
    for (const code of ['en', 'fi']) {
      const option = document.createElement('option');
      option.value = code;
      option.textContent = code.toUpperCase();
      select.append(option);
    }
    label.append(select);
    if (host.id === 'pausePanel') host.querySelector('.panel-header')!.after(label);
    else host.prepend(label);
    selectors.push(select);
  }
  const inScope = (node: Node) => {
    const element = node instanceof Element ? node : node.parentElement;
    return !element?.closest('[data-no-translate]') && element?.closest(scope);
  };
  const update = (node: Node) => {
    if (node instanceof Text && inScope(node)) {
      const current = node.data, previous = originals.get(node);
      const base = previous?.shown === current ? previous.base : current;
      const shown = translate(base, language);
      if (current !== shown) node.data = shown;
      originals.set(node, { base, shown });
    }
    if (node instanceof Element && inScope(node)) {
      const values = attributes.get(node) ?? new Map();
      for (const name of ['aria-label', 'title']) {
        const current = node.getAttribute(name);
        if (current === null) continue;
        const previous = values.get(name), base = previous?.shown === current ? previous.base : current;
        const shown = translate(base, language);
        if (shown !== current) node.setAttribute(name, shown);
        values.set(name, { base, shown });
      }
      attributes.set(node, values);
    }
    for (const child of node.childNodes) update(child);
  };
  const observe = () => observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'title'] });
  const observer = new MutationObserver(records => {
    observer.disconnect();
    for (const record of records) update(record.target);
    observe();
  });
  const apply = () => {
    observer.disconnect();
    document.documentElement.lang = language;
    for (const select of selectors) select.value = language;
    update(root);
    observe();
  };
  for (const select of selectors) select.addEventListener('change', () => {
    language = select.value === 'fi' ? 'fi' : 'en';
    try { localStorage.setItem('new-dawn-language', language); }
    catch (error) { console.error('Could not save language setting', error); notify('Could not save language setting'); }
    apply();
  });
  apply();
}
