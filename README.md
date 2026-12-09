# Pishpirik 🃏

Loja e letrave **Pishpirik** (varianti shqiptar/kosovar i Pişti-t), **2 kundër 2**, në shfletues:

- **Online me shokët** me kod dhome (p.sh. `KX7P2`) ose link `/?room=KX7P2`
- **Vetëm kundër 3 botëve** (pa internet fare), me 3 nivele: Lehtë, Mesatar, Vështirë
- **Zero kosto:** pa server, pa databazë, pa llogari dhe pa API me pagesë. Lidhja bëhet drejtpërdrejt mes shfletuesve (WebRTC përmes PeerJS).

## Si ta nisësh

Duhet Node.js 18+.

```bash
npm i
```

```bash
npm run dev
```

Hape adresën që shfaqet (zakonisht http://localhost:5173).

Komanda të tjera:

```bash
npm test          # testet e motorit, botëve dhe rrjetit (Vitest)
npm run build     # build statik në dist/
npm run preview   # shiko build-in lokalisht
```

## Si ta testosh multiplayer-in lokalisht

1. Hap 4 skeda në shfletues.
2. Në të parën: shkruaj pseudonimin dhe kliko **Krijo dhomë**.
3. Në 3 skedat e tjera: hap linkun e dhomës (ose shkruaj kodin) dhe kliko **Hyr në dhomë**.
4. Uluni në vende dhe hosti klikon **Fillo lojën**. Vendet bosh i zënë botët.

Për këtë duhet internet, sepse PeerJS përdor brokerin publik falas `0.peerjs.com` për t'i lidhur shfletuesit.

**Pa internet:** shto `?local=1` në adresë (p.sh. `http://localhost:5173/?local=1`). Kështu skedat e të njëjtit shfletues lidhen me `BroadcastChannel`. Kodi i lojës është i njëjti, ndryshon vetëm transporti.

## Deploy falas në Vercel

1. Hidhe projektin në GitHub.
2. Në [vercel.com](https://vercel.com) → **Add New… → Project** → zgjidh repon.
3. Vercel e njeh vetë Vite-n: Build `npm run build`, Output `dist`. Kliko **Deploy**.

Ose nga terminali:

```bash
npx vercel --prod
```

`vercel.json` i dërgon të gjitha rrugët te `index.html`, që linqet `/?room=…` të funksionojnë.
Nuk duhen variabla mjedisi apo sekrete.

### Alternativë: GitHub Pages

```bash
npx vite build --base=/EMRI-I-REPOS/
```

Pastaj publiko `dist/` (p.sh. me GitHub Actions ose degën `gh-pages`). Loja përdor vetëm `?room=`, kështu që nuk ka nevojë për rregulla SPA.

### (Opsionale) PeerServer i yti

Si parazgjedhje përdoret cloud-i publik falas i PeerJS. Nëse do serverin tënd (p.sh. `npx peerjs --port 9000`), vendos këto në build:
`VITE_PEER_HOST`, `VITE_PEER_PORT`, `VITE_PEER_PATH`, `VITE_PEER_SECURE`.

## Si funksionon rrjeti

- Shfletuesi që krijon dhomën është **hosti**: ka pakon e letrave, kontrollon çdo lëvizje dhe u dërgon të tjerëve gjendjen. ID-ja e tij në PeerJS është `pishpirik-KODI`.
- Klientët dërgojnë vetëm qëllime (`luaj letrën X`, `prit`, `chat`) dhe vizatojnë atë që u dërgon hosti.
- **Informacioni i fshehur:** secili merr vetëm letrat e veta. Për të tjerët vjen vetëm numri i letrave. Letrat e mbyllura të tavolinës nuk dërgohen kurrë para fundit të raundit.
- **Heartbeat:** klienti dërgon sinjal çdo 3 sekonda.
  - Pas ~15 sekondash pa sinjal, lojtari shënohet "jashtë" dhe **një bot luan për të**.
  - Në dhomë (para lojës), vendi i mbahet 2 minuta.
- **Rikthimi automatik:** klienti nuk dorëzohet kurrë.
  - Provon vazhdimisht të rilidhet.
  - Rilidhet menjëherë kur kthehesh te shfletuesi (zhbllokon telefonin, kalon nga WhatsApp) ose kur kthehet interneti.
  - Rifreskimi i faqes të kthen vetë në lojë, pa klikuar asgjë.
- **Nga një skedë/pajisje tjetër:** hyr me **të njëjtin pseudonim** dhe e merr vendin mbrapsht, pasi lidhja e vjetër të ketë heshtur për 5 sekonda.
- **Ekrani nuk fiket** gjatë lojës online (Wake Lock), sepse ekrani i fikur e ngrin faqen dhe e prish lidhjen.
- **Nëse telefoni i hostit fiket për pak:** kur kthehet, hosti nuk i nxjerr të gjithë nga loja.
- **Nëse hosti rifreskon faqen:** loja ruhet në `localStorage` dhe dhoma rihapet automatikisht (deri në 3 orë). Lojtarët rilidhen vetë.
- **Shikuesit** mund të zënë vendin e një boti gjatë lojës.
- **Kufizim:** nëse hosti e mbyll skedën, loja ndalet për të gjithë.

## Rregullat (përmbledhje)

**Lojtarët:** 4 lojtarë në 2 ekipe; partnerët ulen përballë (vendet 1 & 3 kundër 2 & 4). Loja shkon kundër akrepave të orës, pra te lojtari në të djathtë të dilerit. Pako standarde me 52 letra.

**Prerja** (në çdo raund):

1. Dileri përzien. Lojtari në të majtë të tij pret.
2. Nga fundi i pjesës së prerë:
   - 1 letër **hapet** në tavolinë;
   - 3 letra vihen **të mbyllura** poshtë saj.

   Tavolina ka 4 letra. Letra e hapur është ajo sipër.
3. Edhe 1 letër nga fundi hapet dhe vendoset te dileri. Ajo bëhet letra e fundit e pakos, kështu që i bie **dilerit në ndarjen e fundit**.
4. Të dyja letrat e hapura shfaqen në ekran.
5. **Xhandari (J) nuk hapet kurrë në prerje.** Nëse letra që duhet hapur (letra e tavolinës ose ajo e dilerit) është J, ajo kthehet në pako pa u parë, në vend të rastësishëm, dhe hapet letra tjetër nga fundi. Letrat e mbyllura mund të jenë J.

**Ndarja:** nga 3 letra, derisa secili ka 6. Nga 48 letrat dalin 2 ndarje për raund.

**Radha:** lojtari hedh një letër:

- **Me të njëjtën letër** si ajo sipër, merr gjithë grumbullin, edhe letrat e mbyllura.
- **Xhandari (J)** merr çdo grumbull. Mbi tavolinë bosh, J thjesht vendoset.
- Përndryshe letra vendoset sipër.

**Baster:** në tavolinë ka vetëm 1 letër dhe lojtari tjetër e merr me të njëjtën letër. Vlen **10 pikë**. **J mbi J** vlen **25**. J mbi një letër tjetër është marrje e zakonshme.

**Baster mbi baster:** nëse ekipi kundërshtar ka bërë baster në këtë raund dhe pastaj bën baster ekipi yt:

- kundërshtarit i hiqet basteri i fundit (+10, ose +25 për J mbi J);
- ti nuk merr asgjë për këtë baster.

Nëse kundërshtari nuk ka baster që vlen, merr +10 normalisht.

**Letrat e para:** ekipi që merr grumbullin e parë (me 3 letrat e mbyllura të prerjes) i sheh ato letra: të dy partnerët. Kjo është një avantazh. Kundërshtarët nuk i shohin deri në fund të raundit.

**Fundi i raundit:** letrat që mbeten në tavolinë i merr ekipi që mori i fundit. Pikët:

| Çka                                     | Pikë        |
| --------------------------------------- | ----------- |
| Çdo A, K, Q, J, 10                       | 1 (gjithsej 20) |
| 2♣ ("2shi i mirë")                       | 1           |
| 10♦                                      | +1 (gjithsej 2) |
| Shumica e letrave (27+)                  | 3 (në 26–26 digjen) |
| **Gjithsej për raund**                   | **25** (+ basterët) |

**Fitorja:** ekipi i parë që arrin **151**. Nëse të dy e kalojnë në të njëjtin raund, fiton ai me më shumë pikë. Dileri ndërrohet çdo raund.

### Supozimet ku rregulli nuk ishte plotësisht i qartë

1. Vendet numërohen kundër akrepave:
   - lojtari tjetër = vendi + 1 = në të djathtë të dilerit;
   - pret ai në të majtë të dilerit;
   - fillon dhe merr letrat i pari ai në të djathtë të dilerit;
   - dileri kalon në të djathtë çdo raund;
   - dileri i parë zgjidhet rastësisht.
2. Prerësi zgjedh sa letra ngre (8–44). Pakoja e re është: pjesa e dilerit sipër, pastaj pjesa e mbetur e prerësit, dhe letra e hapur e dilerit në fund.
3. Letrat e mbyllura të tavolinës i sheh vetëm ekipi që i merr (edhe botët e atij ekipi). Për kundërshtarët ato zbulohen vetëm në fund të raundit, dhe pikët "live" të tyre llogariten pa to.
4. Baster ka vetëm kur dikush ka hedhur në tavolinë bosh. 4 letrat fillestare nuk japin kurrë baster. Baster me letrën e fundit të raundit vlen.
5. Nëse askush nuk merr asgjë gjatë raundit (praktikisht e pamundur), letrat e mbetura shkojnë te ekipi i dilerit.
6. Nëse të dy ekipet kanë ≥151 dhe barazim të saktë, loja vazhdon edhe një raund.
7. Paneli «Letrat e dalura» është i fikur si parazgjedhje dhe e ndez vetëm hosti. Kur është i fikur, lista e letrave të luajtura nuk u dërgohet fare klientëve.
8. Baster mbi baster vlen vetëm brenda të njëjtit raund. Një baster anulon gjithmonë një baster të kundërshtarit, pavarësisht vlerës (10 ose 25). Nëse kundërshtari ka disa, anulohet më i fundit. Basteri që anuloi nuk mund të anulohet vetë, sepse vlen 0.
9. Vendi merret mbrapsht me të njëjtin pseudonim (pa dallim shkronjash të mëdha/vogla), për sa kohë një bot luan në atë vend.

## Botët

- **Lehtë:** luan një letër të rastësishme.
- **Mesatar:**
  - merr kur mundet, duke parapëlqyer marrjet me pikë;
  - nuk e harxhon J-në kot;
  - shmang lënien e një letre të vetme në tavolinë.
- **Vështirë:** numëron letrat që ka parë: të luajturat, të hapurat dhe të vetat.
  - Llogarit gjasat që kundërshtari i radhës ka letrën që merr.
  - I ruan J-të për grumbuj të mëdhenj.
  - Hedh letrat që kanë dalë pothuajse të gjitha.
  - Në tavolinë bosh hedh vetëm letra nga të cilat kanë dalë të paktën 3.

Botët presin 600–1200 ms para se të luajnë. Në testet tona (400 ndeshje), "Vështirë" fiton ~88% kundër "Mesatar".

## Struktura

```
src/
  engine/   motori i lojës (TypeScript i pastër, deterministik, pa React)
    types.ts  deck.ts (përzierje me seed)  rules.ts  scoring.ts  reducer.ts  view.ts (informacioni i fshehur)
  bot/      inteligjenca e botëve (3 nivele)
  net/      PeerJS / BroadcastChannel, hosti (RoomHost), klienti (RoomClient), heartbeat, rilidhja
  ui/       ekranet: Home, Lobby, Table, RoundSummary/GameOver, Chat; letrat të vizatuara me SVG
```

Testet (`npm test`) mbulojnë:

- rregullat e marrjes, basterin, J mbi J, baster mbi baster dhe marrjen e fundit;
- letrat e para: i sheh vetëm ekipi që i merr;
- 25 pikë për raund (22 në 26–26);
- simulime të plota ndeshjesh;
- forcën e botëve;
- protokollin host/klient: informacioni i fshehur, lëvizjet e palejuara, shkëputja → bot, rikthimi me pseudonim.
