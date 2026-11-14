# Psycho · Maîtrise de soi

Application mobile React Native (CLI, sans Expo) de **contrôle de soi** et de **suivi psychologique quotidien** fondée
sur les archétypes masculins et féminins : programme du jour (exercices, lecture biblique, lecture philosophique), bilan
matin / soir, objectifs du jour à l'année avec notes, **graphiques de progression**, sauvegarde locale, synchronisation
Google Sheets et rappels natifs du matin et du soir.

Même socle que `kelasi-mobile` et `dilonga-mobile` : React Native **0.86.3**, React 19.2.3, CLI 20.2.0, React Navigation 7,
Zustand, AsyncStorage v3, NetInfo, react-native-dotenv, Zod, mêmes scripts PowerShell Android, mêmes thème,
composants (`Card`, `Button`, `Input`, `TabIcon`, `Screen`) et graphiques (`components/charts`).

## Applications similaires étudiées

| App                            | Points forts repris                                                    | Ce qui manquait                                                             |
| ------------------------------ | ---------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Stoic**                      | Check-up matin / soir guidés, citations stoïciennes, journal structuré | Pas d'archétypes, pas de dimension biblique, pas d'objectifs multi-horizons |
| **Reflectly**                  | Check-in émotionnel en une minute, prompts quotidiens                  | Peu de structure, pas d'export tableur                                      |
| **Journey**                    | Suivi humeur ↔ activités, objectifs personnalisables, graphiques       | Pas de programme quotidien proposé                                          |
| **Life Note**                  | Réflexion profonde « avec les grands esprits », dimension spirituelle  | Pas de suivi chiffré de l'état                                              |
| **Stoic Journal AI**           | Citation du jour + prompt de réflexion + humeur                        | Pas d'objectifs, pas de synchro tableur                                     |
| **Mythos (quiz d'archétypes)** | Cartes quotidiennes par archétype                                      | Pas de suivi dans la durée                                                  |
| **Template Notion KWML**       | Fiches Roi / Guerrier / Magicien / Amant, suivi hebdo                  | Pas mobile, pas de rappels, pas de pendant féminin                          |

## Fonctionnalités

- **Profil** masculin (Roi, Guerrier, Magicien, Amant — Moore & Gillette), féminin (Reine, Mère, Amazone, Sage-Mystique,
  Amante — d'après Toni Wolff) ou intégral (les 9).
- **Aujourd'hui** : anneau d'avancement et barres des 7 derniers jours, archétype du jour (rotation, ou un jour sur deux
  l'archétype le plus faible), verset (Segond 1910), plan de lecture (Proverbes, Psaumes, Évangiles), citation
  philosophique, 6 pratiques à cocher, objectifs du jour, série de jours consécutifs.
- **Bilan** : matin (intention, sommeil, énergie), plénitude et ombre de chaque archétype, soir (humeur, stress,
  gratitudes, victoires, leçons, notes). Sauvegarde automatique pendant la frappe.
- **Objectifs** jour / semaine ISO / mois / trimestre / année : statut, progression, archétype associé, notes ; par
  période, une évaluation et une note de bilan ; anneau « atteints », répartition des statuts, progression moyenne.
- **Objectifs récurrents** : dans la fiche d'un objectif, « Répéter chaque jour / semaine / mois… » le recrée à zéro à
  chaque nouvelle période (à l'ouverture de l'app). Couper la répétition ou supprimer la dernière occurrence arrête la
  série. **Étapes** : un objectif d'une semaine ou plus se découpe en objectifs de l'horizon inférieur
  (année › trimestre › mois › semaine › jour), avec le compte des étapes atteintes.
- **Progrès** (7, 30 ou 90 jours) — graphiques :
  - anneau de régularité (jours avec bilan) et moyennes humeur / énergie / stress / sommeil ;
  - courbes d'humeur, d'énergie, de stress et de sommeil (par jour sur 7 jours, moyenne hebdomadaire au-delà) ;
  - barres de plénitude et d'ombre par archétype (aux couleurs de chaque archétype) ;
  - barres des pratiques des 7 derniers jours ;
  - taux d'objectifs atteints par horizon ;
  - historique jour par jour, éditable.
- **Recherche** : dans Progrès › Historique, un champ cherche un mot dans tous les bilans, objectifs et notes de
  période, sans tenir compte des accents. Un `#mot` écrit dans une note sert d'étiquette.
- **Contact d'aide** : Réglages › En cas de détresse garde une personne ou un service à appeler ; un bouton d'appel
  apparaît alors sous le message d'aide du coach et du bilan. Les numéros proposés (3114, 0800 32 123, 143, 988) sont à
  vérifier pour ton pays.
- **Lecteur d'écran** : chaque graphique porte un équivalent texte de ses valeurs.
- **Fiche archétype** : courbes plénitude / ombre sur 30 jours, forme mature, ombres, exercices.
- **Rappels natifs** matin et soir via `react-native-notify-kit` (successeur maintenu de Notifee) : déclencheurs
  quotidiens AlarmManager, conservés après redémarrage ; un appui ouvre le programme (matin) ou le bilan (soir).
- **Rappels adaptés** (Réglages › Rappels) : le rappel est sauté quand le bilan correspondant est déjà validé, et un
  rappel unique part en fin de soirée (90 minutes après celui du soir, 23 h 30 au plus tard) quand une série d'au
  moins 2 jours risque de s'arrêter. Les rappels sont recalculés à l'ouverture de l'app et après chaque écriture.
- **Coach** : bouton flottant sur les onglets, qui bat pendant que le coach réfléchit et porte un badge de messages non
  lus ; retour optionnel après le bilan du soir ; conversation à la voix avec les services gratuits d'Android.
- **Verrou** : Réglages › Confidentialité demande l'empreinte ou le code du téléphone à l'ouverture et après
  30 secondes en arrière-plan. Si le téléphone n'a plus de verrouillage d'écran, le verrou se désactive.
- **Sauvegarde** : Réglages › Sauvegarde enregistre un fichier JSON (carnet, objectifs, conversation du coach,
  programmes, bibliothèque ajoutée) là où tu le choisis, et le restaure par fusion : la version la plus récente de
  chaque ligne gagne, rien n'est effacé. L'écran d'accueil propose aussi « J'ai déjà une sauvegarde ». Le fichier
  n'est pas chiffré.
- **Hors ligne d'abord** : chaque écriture est enregistrée immédiatement sur le téléphone (AsyncStorage).
- **Synchronisation Google Sheets** bidirectionnelle : au retour de la connexion, au retour au premier plan, 5 s après
  chaque modification, et par bouton ; fusion « dernier écrit gagne », suppressions propagées.

## Démarrage (Windows / Android)

```powershell
npm install
copy .env.example .env      # puis renseigner la feuille Google (voir ci-dessous)
npm start                   # arrête tous les Metro en cours, puis lance le nouveau
npm run android             # build + installation (scripts/run-android.ps1)
```

Scripts identiques aux autres apps : `android:devices`, `android:reverse` (port Metro 8081), `android:clean`.

`npm run icons` régénère les icônes Android (lanceur, thème monochrome, notification) depuis
[`scripts/generate-icons.js`](scripts/generate-icons.js). Le logo SVG et l'icône 512 × 512 de la fiche Play Store sont
dans `assets/brand/`.
JDK 17 (Eclipse Adoptium) et SDK Android sont configurés dans `scripts/android-env.ps1` et `android/gradle.properties`.

Vérifications : `npm run check` (ESLint + TypeScript) et `npm test` (Jest) — exécutés aussi par la CI GitHub.

> Android 12+ : pour des rappels à la minute près, autorisez « Alarmes et rappels » (bouton dans Réglages). Sans cette
> autorisation, Android peut décaler légèrement l'heure d'affichage.

## Synchronisation Google Sheets

1. Créez un Google Sheet vide, puis **Extensions › Apps Script**.
2. Remplacez le contenu de `Code.gs` par [`google-apps-script/Code.gs`](google-apps-script/Code.gs).
3. **Paramètres du projet (⚙️) › Propriétés du script** : ajoutez `SYNC_TOKEN` avec un secret long et aléatoire.
4. **Déployer › Nouveau déploiement › Application Web** — « Exécuter en tant que : **Moi** », « Qui a accès : **Tout le
   monde** ». Autorisez l'accès à la feuille quand Google le demande.
5. Renseignez le fichier `.env` (non versionné) puis reconstruisez l'app — les valeurs sont lues à la compilation par
   `react-native-dotenv` :

   ```dotenv
   PSYCHO_SHEETS_SYNC_URL=https://script.google.com/macros/s/AKfy…/exec
   PSYCHO_SHEETS_SYNC_TOKEN=<valeur de SYNC_TOKEN>
   ```

   ```powershell
   npm start -- --reset-cache   # obligatoire après une modification de .env
   npm run android
   ```

   **Réglages › Synchronisation** indique alors « Feuille configurée » et propose « Synchroniser maintenant ». Si l'URL
   change, l'app renvoie et récupère tout depuis le début avec la nouvelle feuille.

> **Le jeton n'est pas dans l'APK de production.** `PSYCHO_SHEETS_SYNC_TOKEN` ne sert qu'en développement (build de
> debug). Dans un APK de production, **Réglages › Synchronisation** demande une fois le « code d'accès » (la valeur de
> `SYNC_TOKEN`) et le garde dans le Keystore Android (`react-native-keychain`). Il n'entre jamais dans le fichier de
> sauvegarde. L'URL du script reste compilée dans l'APK : seule, elle ne donne accès à rien.

Le script crée une feuille par table :

| Feuille            | Clé `id`           | Contenu                                                                                                                                                      |
| ------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `checkins`         | `2026-10-31`       | humeur, énergie, stress, sommeil, intention, gratitudes, victoires, leçons, notes, matin / soir validés                                                      |
| `archetype_scores` | `2026-10-31:roi`   | plénitude (1–5), ombre (1–5)                                                                                                                                 |
| `program_log`      | `2026-10-31:bible` | pratique du jour cochée ou non                                                                                                                               |
| `goals`            | UUID               | période, clé (`2026-W44`, `2026-Q4`…), intitulé, notes, statut, progression, archétype, répétition (`recurring`, `series_id`), objectif parent (`parent_id`) |
| `reviews`          | `week:2026-W44`    | évaluation et note de bilan de la période                                                                                                                    |

Chaque ligne porte `updated_at`, `deleted` (suppression logique) et `_synced_at` (heure serveur, pour ne renvoyer que les
nouveautés). Les cellules sont au format texte pour que Google Sheets ne transforme pas les dates ; vous pouvez ajouter
vos propres onglets d'analyse (tableaux croisés, graphiques) qui lisent ces feuilles.

## Coach

Le coach répond à partir des bilans, des archétypes et des objectifs. Il passe par le **script Google**, qui essaie
**Claude**, **OpenAI**, puis **Gemini**, avant les secours NVIDIA et le service compatible configuré. Une clé absente ou
un appel en échec fait passer au fournisseur suivant. En développement seulement, il se rabat sur votre **serveur privé** : son adresse et son
modèle ne sont pas compilés dans l'APK de production. Sans configuration, le bouton n'apparaît pas.

Sous chaque réponse, l'écran affiche le fournisseur utilisé. Si tous les fournisseurs échouent, il indique ceux essayés
et leurs codes HTTP. Il ne montre ni le modèle, ni l'adresse, ni les noms de clés.

Les clés Claude, OpenAI et Gemini ne sont jamais dans l'app, seulement dans les propriétés du script :

1. Dans **Paramètres du projet › Propriétés du script**, ajoutez les clés disponibles : `CLAUDE_API_KEY`, `OPENAI_API_KEY`
   et `GEMINI_API_KEY`. `OPENAI_MODEL` est facultatif (défaut `gpt-4.1-mini`), comme `GEMINI_MODEL`
   (défaut `gemini-3.6-flash`). Ne mettez pas ces clés dans le `.env` mobile.
2. Collez la dernière version de [`Code.gs`](google-apps-script/Code.gs), puis **Déployer › Gérer les déploiements ›
   Modifier › Nouvelle version**. Google demande d'autoriser les appels externes.
3. Renseignez `.env`, y compris `PSYCHO_SHEETS_SYNC_TOKEN` (voir Synchronisation Google Sheets) :

   ```dotenv
   PSYCHO_COACH_VIA_SCRIPT=true
   PSYCHO_COACH_URL=http://127.0.0.1:1234/v1
   PSYCHO_COACH_MODEL=google/gemma-4-e4b
   PSYCHO_COACH_TOKEN=
   ```

4. Lancez `npm start -- --reset-cache`, puis `npm run android`.

Si l'app installée utilise déjà ce script, ajoutez la clé et redéployez le script : aucune mise à jour de l'app n'est
nécessaire pour activer le repli OpenAI. Une nouvelle compilation affichera le fournisseur sous chaque réponse et le
détail des fournisseurs essayés en cas d'échec.

Après le déploiement du script, les journaux d'exécution indiquent le fournisseur essayé, son résultat et son code HTTP,
sans enregistrer la question ni la clé. Une version mobile reconstruite affiche aussi le fournisseur sous chaque réponse
et les fournisseurs essayés en cas d'échec.

**Avec le script, vos données quittent le téléphone** : un résumé du carnet (notes, humeur, objectifs) et la conversation
passent par votre script, puis partent chez Anthropic, OpenAI si Claude est indisponible, puis Google si OpenAI échoue.
Les secours configurés sont essayés ensuite. L'app l'indique dans l'écran du coach et dans Réglages. Le script n'écrit
rien dans la feuille et ne journalise ni les questions ni les clés : ses journaux ne contiennent que le fournisseur, le
résultat et le code HTTP.

- **Gemini** : utilisez une clé d'un projet avec facturation active. Sur l'offre gratuite, Google peut relire le contenu
  et s'en servir pour améliorer ses produits, et ses conditions demandent de ne pas y envoyer de données personnelles.
- **Jeton** : `SYNC_TOKEN` n'est plus dans l'APK de production, seulement dans le Keystore du téléphone après saisie.
  Un build de debug le contient toujours : ne le distribuez pas. Plafonnez vos dépenses dans chaque console.
- **Refus de sécurité** : si Claude ou OpenAI refuse une demande, elle n'est pas renvoyée à un autre service.
- **OpenAI** : l'appel utilise [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)
  avec `max_completion_tokens` et `store: false`.

Les conversations restent sur le téléphone sous `@psycho/coach` (1 000 derniers messages), hors de la synchronisation
Google Sheets. Comme `allowBackup` est désactivé, elles disparaissent si l'app est désinstallée ou le téléphone perdu,
sauf si tu as enregistré une sauvegarde (Réglages › Sauvegarde).

**Retour après le bilan** : à la validation du bilan du soir, le coach prépare un retour en arrière-plan, une fois par
bilan et seulement pour le jour même. Le bouton 💬 bat pendant ce temps, puis affiche un badge. Le bilan part donc sans
autre geste : l'interrupteur de Réglages coupe ce retour et le texte associé dit où il part.

**Synthèse de la semaine** : le dimanche, ce retour devient une synthèse en trois points (ce qui a progressé, ce qui
revient, un cap pour la semaine suivante). Elle s'affiche aussi dans Objectifs › Semaine, sous les notes de bilan, où
un bouton permet de la demander à la main pour la semaine en cours. Une seule synthèse par semaine.

**Programme de demain** : à la même validation, le coach choisit l'archétype, le verset, la lecture et l'exercice du
lendemain d'après le carnet (stress, sommeil, humeur, ombres, notes). Il ne choisit que des identifiants de la
bibliothèque : un identifiant inconnu fait rejeter le choix, et l'app revient au calcul habituel. Hors connexion, la
demande attend le retour du réseau ; elle est abandonnée une fois le jour passé. Les choix restent sur le téléphone
(`@psycho/plans`, 30 jours).

**Bibliothèque** : 162 versets Louis Segond 1910 dans [`verses.ts`](src/content/verses.ts), générés depuis
api.getbible.net (traduction `ls1910`) pour éviter toute citation de mémoire, et 49 lectures dans
[`philosophy.ts`](src/content/philosophy.ts). Chaque entrée porte des thèmes (paix, courage, colère, repos…) et des
archétypes. Les citations d'auteurs étrangers sont des formulations françaises usuelles, à vérifier sur une édition de
référence avant publication.

**Enrichissement en arrière-plan** : une fois par jour avec le réseau (interrupteur dans Réglages), le coach propose
de nouveaux versets et citations à partir de la seule liste de ce qui existe déjà, sans le carnet. L'app vérifie
chaque verset en récupérant son texte exact sur api.getbible.net, et garde une citation seulement si Wikiquote la
contient mot pour mot sur une page de l'auteur. Les ajouts restent sur le téléphone (`@psycho/library`), sans doublon
d'identifiant ni de texte.

**Sans répétition** : le verset et la lecture montrés chaque jour sont mémorisés (`@psycho/plans`, 400 jours). Un
élément déjà vu ne revient qu'une fois toute la bibliothèque parcourue, et le choix d'un jour ne change plus, même si
la bibliothèque grandit. Sans coach ni réseau, le programme habituel s'affiche toujours : il n'est jamais vide.

**Voix** : le bouton 🎤 de l'écran du coach lance une conversation (écoute, réponse lue, nouvelle écoute) et « Écouter »
lit un message. L'app utilise `SpeechRecognizer` et `TextToSpeech` d'Android, gratuits et sans clé, via le module
[`CoachVoiceModule.kt`](android/app/src/main/java/com/psychomobile/CoachVoiceModule.kt). Un changement de ce module
demande un nouveau `npm run android`. Après une modification de `src/specs`, supprimez d'abord `android/app/.cxx` : sinon
le build réussit, mais le module reste absent et les boutons de voix n'apparaissent pas.

- La reconnaissance sur le téléphone est utilisée quand Android la propose. Si elle manque, ne répond pas en 4 s ou n'a
  pas le français, l'app le dit et le prochain appui sur 🎤 passe par le service vocal du téléphone, qui peut envoyer
  l'audio à ses serveurs. L'app l'indique dans Réglages, sur l'écran du coach et pendant l'écoute.
- La lecture n'utilise qu'une voix française installée sur le téléphone, jamais une voix réseau. Sans elle, l'app demande
  de l'installer dans les réglages de synthèse vocale d'Android.
- Le silence termine la conversation. En mode local, le français peut devoir être téléchargé une première fois.

Sans `PSYCHO_COACH_VIA_SCRIPT=true`, le coach reste entièrement sur votre serveur : si celui-ci est éteint, il l'indique
et rien ne part ailleurs.

Démarrage avec [LM Studio](https://lmstudio.ai), une fois le modèle téléchargé :

```powershell
lms server start
npm run android   # relaie aussi le port 1234 du PC vers le téléphone ou l'émulateur (adb reverse)
```

Le modèle se charge à la première question. Comptez 20 à 60 secondes par réponse avec 8 Go de VRAM.

**Ce que garantit l'app** : `PSYCHO_COACH_URL` doit être une adresse privée (`127.x`, `10.x`, `172.16-31.x`, `192.168.x`,
`100.64-127.x` ou `*.ts.net`), sinon ce serveur est ignoré (`src/utils/private-url.ts`).

**Ce qu'elle ne peut pas garantir** : ce que fait le serveur derrière cette adresse. Un serveur configuré avec un
fournisseur cloud y enverrait vos données.

**Hors du PC** : `adb reverse` ne fonctionne qu'en USB. En développement, installez
[Tailscale](https://tailscale.com) sur le PC et le téléphone, puis exposez le serveur en HTTPS sur votre réseau privé
avec `tailscale serve`. N'utilisez pas `tailscale funnel`, qui le publierait sur Internet.

> **OpenClaw et Hermes Agent** sont compatibles (API OpenAI), mais déconseillés ici : ce sont des agents, pas des
> modèles. Ils ne rendent rien privé par eux-mêmes, et leur clé donne un accès opérateur à la machine (terminal compris
> pour Hermes). Cette clé serait extractible de l'APK. Un serveur de modèle comme LM Studio ou Ollama n'expose que le
> modèle.

## Architecture

```
App.tsx / index.js        Point d'entrée (AppProviders) ; handler de notifications en arrière-plan
src/
  app/                    AppProviders : SafeArea › Theme › Navigation ; hydratation, verrou, et démarrage des
                          surveillances (synchro, programme, rappels, widget, mémoire du coach, objectifs récurrents)
  navigation/             RootNavigator (stack), MainTabs (onglets flottants), types, navigation-ref
  screens/                Today, Checkin, Goals, Progress, Settings, Onboarding, GoalDetail, Archetype, DayCheckin, Coach
  components/
    charts/               RingChart, BarChart, LineChart, ProgressBarsChart, SplitChart, StatsChart (repris de kelasi)
    checkin/              CheckinForm, CheckinSummary, DayNav
    coach/                CoachFab, ListenButton, HelpCallButton
    goals/                CoachGoalSuggestions
    layout/ ui/           Screen, LockScreen, TabIcon, Button, IconButton, Card, Input, Chip, Scale, ProgressBar,
                          TimeStepper
  content/                Archétypes, exercices, versets, lectures, générateur de programme, textes et consignes du coach
  services/
    local-db              AsyncStorage : une clé par ligne, tout en mémoire, drapeau « à synchroniser »
    journal               Requêtes : bilans, archétypes, objectifs (récurrents, étapes), recherche, série
    sync                  Google Sheets
    notifications         Rappels du matin et du soir, rappels adaptés, rattrapage de série
    coach, coach-memory   Appel du coach (script, puis serveur privé en développement) et mémoire entre conversations
    plan, enrichment      Programme du lendemain et enrichissement de la bibliothèque
    goal-suggestions      Objectifs proposés par le coach
    backup                Fichier de sauvegarde et restauration par fusion
    secure                Keystore : verrou du carnet et code d'accès de la feuille
    widget                État du jour envoyé au widget
  specs/                  Modules natifs (codegen) : NativeCoachVoice, NativeBackupFile, NativeTodayWidget
  stores/                 settings, access, lock, sync, theme, coach, coach-memory, plan, library, voice
                          (Zustand, hydratation manuelle comme kelasi)
  hooks/                  useDb, useEnv, useKeyboardHeight, useLoop
  theme/                  Couleurs (clair / sombre), espacements, typographie, ThemeContext
  utils/                  dates et périodes, stats (modèles de graphiques), insights (tendances), uuid, fetch
  config/env.ts           Variables .env et code d'accès saisi dans Réglages
android/app/src/main/java/com/psychomobile/
                          AppPackage (modules natifs), CoachVoiceModule, BackupFileModule, TodayWidgetModule,
                          TodayWidgetProvider (widget)
google-apps-script/       Web App de synchronisation et relais du coach
__tests__/                Jest : dates & programme, graphiques, tendances, base locale & synchro, sauvegarde, verrou,
                          code d'accès, rappels, widget, coach & mémoire, objectifs récurrents, recherche, écrans
```

### Stockage local

Chaque ligne est une clé AsyncStorage et tout est chargé en mémoire au démarrage. Un an de carnet représente environ
6 000 lignes : c'est rapide. Avec les journaux de synchronisation (actifs en développement), la console affiche le nombre de lignes et la durée du chargement
(`[db] … lignes chargées en … ms`). Si ce chargement dépasse la seconde sur ton téléphone, il faudra passer à SQLite
ou MMKV ; le fichier de sauvegarde (Réglages › Sauvegarde) permet de le faire sans perdre de données.

Après l'ajout d'un module dans `src/specs`, supprime `android/app/.cxx` avant `npm run android`.

**Widget** : appui long sur l'écran d'accueil › Widgets › Psycho. Il montre la série, l'archétype du jour et l'état
du bilan, jamais une note. Un appui ouvre le bilan.

## Contenus et sources

- Archétypes : R. Moore & D. Gillette, _King, Warrior, Magician, Lover_ (1990) ; Toni Wolff (Mère, Hétaïre, Amazone,
  Médiale) avec la Reine comme centre ordonnateur.
- Versets : Louis Segond 1910 (domaine public). Citations philosophiques : formulations françaises usuelles. Tout est
  modifiable dans `src/content/readings.ts`.

Cet outil d'introspection ne remplace pas un accompagnement médical ou psychologique.
