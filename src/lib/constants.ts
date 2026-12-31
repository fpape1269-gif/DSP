export const ADMIN_EMAIL = 'fpape1269@gmail.com';
export const SUBSCRIPTION_PRICE_FCFA = 300;
export const PLAN_DURATION_DAYS = 30;
export const TRIAL_DURATION_HOURS = 24;
export const WAVE_PHONE_DISPLAY = '76 757 23 07';
export const WAVE_PHONE_RAW = '767572307';

export interface SubjectSeed {
  id: string;
  code: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  order: number;
}

export const DEFAULT_SUBJECTS: SubjectSeed[] = [
  {
    id: 'svt',
    code: 'SVT',
    name: 'SVT',
    description: 'Sciences de la Vie et de la Terre : biologie cellulaire, génétique et géologie.',
    color: '#059669',
    icon: 'leaf',
    order: 1,
  },
  {
    id: 'gh',
    code: 'GH',
    name: 'GH',
    description: 'Géographie et Histoire : civilisations, repères chronologiques et espaces.',
    color: '#0284C7',
    icon: 'globe',
    order: 2,
  },
  {
    id: 'ec-com',
    code: 'EC COM',
    name: 'EC COM',
    description: 'Économie et Communication : échanges, marchés et expression professionnelle.',
    color: '#D97706',
    icon: 'briefcase',
    order: 3,
  },
  {
    id: 'go',
    code: 'GO',
    name: 'GO',
    description: 'Gestion et Organisation : méthodes de travail, planification et pilotage.',
    color: '#7C3AED',
    icon: 'layers',
    order: 4,
  },
  {
    id: 'maths',
    code: 'MATHS',
    name: 'MATHS',
    description: 'Mathématiques : algèbre, fonctions, probabilités et géométrie.',
    color: '#DC2626',
    icon: 'calculator',
    order: 5,
  },
  {
    id: 'musique',
    code: 'MUSIQUE',
    name: 'MUSIQUE',
    description: 'Éducation musicale : solfège, rythmes, écoute analytique et histoire des arts.',
    color: '#0D9488',
    icon: 'music',
    order: 6,
  },
];

export interface SampleLessonSeed {
  id: string;
  subjectId: string;
  title: string;
  description: string;
  order: number;
  estimatedMinutes: number;
  body: string;
}

export const SAMPLE_LESSONS: SampleLessonSeed[] = [
  {
    id: 'svt-cellule-vivante',
    subjectId: 'svt',
    title: 'La cellule, unité fondamentale du vivant',
    description: 'Organisation de la cellule animale et végétale, rôles des organites et membrane plasmique.',
    order: 1,
    estimatedMinutes: 8,
    body: `# La cellule, unité fondamentale du vivant

Tous les êtres vivants sont constitués d'une ou de plusieurs cellules. La cellule est donc l'unité structurale et fonctionnelle du vivant.

## 1. Les éléments communs à toute cellule
- **La membrane plasmique** : elle délimite la cellule et contrôle les échanges avec le milieu extérieur.
- **Le cytoplasme** : liquide gélatineux dans lequel baignent les organites.
- **L'information génétique (ADN)** : elle dirige l'activité cellulaire et se transmet lors de la division.

## 2. Différences entre cellule animale et végétale
> La cellule végétale possède en plus une paroi cellulosique rigide, des chloroplastes (siège de la photosynthèse) et une grande vacuole centrale.

## Points essentiels à retenir
1. Les organismes **unicellulaires** ne comportent qu'une seule cellule (ex. levures, bactéries).
2. Les organismes **pluricellulaires** associent des millions de cellules spécialisées en tissus et organes.
3. Le microscope optique permet d'observer les structures de base à l'échelle du micromètre.`,
  },
  {
    id: 'gh-grandes-decouvertes',
    subjectId: 'gh',
    title: 'Les grands repères de la géographie humaine',
    description: 'Répartition de la population mondiale, foyers de peuplement et dynamiques urbaines.',
    order: 1,
    estimatedMinutes: 7,
    body: `# Les grands repères de la géographie humaine

La population mondiale est très inégalement répartie à la surface du globe.

## 1. Les trois grands foyers de peuplement
- **L'Asie de l'Est** (Chine, Japon, Corée).
- **L'Asie du Sud** (Inde, Pakistan, Bangladesh).
- **L'Europe** ainsi que les littoraux d'Afrique de l'Ouest et d'Amérique du Nord.

## 2. Facteurs de concentration
La présence d'eau douce, de plaines agricoles fertiles, d'un climat tempéré et l'accès aux axes maritimes expliquent historiquement la densité des villes.

> À retenir : plus de la moitié de l'humanité vit aujourd'hui en milieu urbain.`,
  },
  {
    id: 'maths-fonctions-affines',
    subjectId: 'maths',
    title: 'Fonctions linéaires et affines',
    description: 'Définition, coefficient directeur, ordonnée à l’origine et représentation graphique.',
    order: 1,
    estimatedMinutes: 10,
    body: `# Fonctions linéaires et affines

Une fonction affine associe à tout nombre réel \`x\` le nombre \`f(x) = ax + b\`.

## 1. Vocabulaire clé
- **a** est le *coefficient directeur* (la pente de la droite).
- **b** est l'*ordonnée à l'origine* (la valeur de \`f(0)\`).
- Lorsque \`b = 0\`, la fonction est dite **linéaire** et sa droite passe par l'origine du repère.

## 2. Sens de variation
1. Si \`a > 0\`, la fonction est **croissante**.
2. Si \`a < 0\`, la fonction est **décroissante**.
3. Si \`a = 0\`, la fonction est **constante**.

## Exemple pratique
Pour calculer le coût d'un abonnement fixe de 300 FCFA par mois sur \`x\` mois :
\`C(x) = 300x\``,
  },
  {
    id: 'ec-com-communication',
    subjectId: 'ec-com',
    title: 'Les principes de la communication efficace',
    description: 'Schéma émetteur-récepteur, canal, message et gestion du retour d’information.',
    order: 1,
    estimatedMinutes: 6,
    body: `# Les principes de la communication efficace

Communiquer consiste à transmettre un message clair afin qu'il soit compris et suivi d'une réaction adaptée.

## Les composantes essentielles
- **Émetteur** : personne ou organisation à l'origine du message.
- **Message** : idée, consigne ou information formulée.
- **Canal** : support oral, écrit ou numérique.
- **Récepteur** : destinataire du message.
- **Feedback** : réponse permettant de vérifier la bonne compréhension.

> Une communication réussie s'appuie toujours sur l'écoute active et la précision du vocabulaire.`,
  },
  {
    id: 'go-organisation-travail',
    subjectId: 'go',
    title: 'Méthode et planification des révisions',
    description: 'Prioriser ses objectifs, structurer son emploi du temps et limiter les distractions.',
    order: 1,
    estimatedMinutes: 5,
    body: `# Méthode et planification des révisions

Une bonne organisation permet d'apprendre durablement sans surcharge.

## 1. Prioriser avec méthode
Classez vos chapitres selon deux critères : l'**importance** pour l'examen et votre **niveau de maîtrise** actuel.

## 2. La technique des sessions courtes
1. Travaillez **25 minutes** avec concentration totale.
2. Faites une pause de **5 minutes**.
3. Notez en 3 lignes ce que vous avez retenu avant de passer au sujet suivant.`,
  },
  {
    id: 'musique-rythme-mesure',
    subjectId: 'musique',
    title: 'Introduction au rythme et aux mesures',
    description: 'Pulsation, temps forts, figures de notes (ronde, blanche, noire, croche) et chiffrage.',
    order: 1,
    estimatedMinutes: 6,
    body: `# Introduction au rythme et aux mesures

Le rythme organise les sons et les silences dans le temps.

## 1. La pulsation
La pulsation est le battement régulier d'un morceau. Elle est divisée en groupes égaux appelés **mesures**.

## 2. Valeurs des principales notes (mesure 4/4)
- **La ronde** : 4 temps
- **La blanche** : 2 temps
- **La noire** : 1 temps
- **La croche** : 1/2 temps

> Astuce d'étude : battez la pulsation avec la main tout en lisant les rythmes à voix haute.`,
  },
];

export const SUBJECT_COLOR_PALETTE = [
  { label: 'Émeraude', value: '#059669' },
  { label: 'Océan', value: '#0284C7' },
  { label: 'Ambre', value: '#D97706' },
  { label: 'Violet', value: '#7C3AED' },
  { label: 'Carmin', value: '#DC2626' },
  { label: 'Sarcelle', value: '#0D9488' },
  { label: 'Indigo', value: '#4F46E5' },
  { label: 'Forêt', value: '#15803D' },
];

export const SUBJECT_ICON_OPTIONS = [
  { id: 'leaf', label: 'Sciences / Vie' },
  { id: 'globe', label: 'Géographie / Histoire' },
  { id: 'briefcase', label: 'Économie / Commerce' },
  { id: 'layers', label: 'Gestion / Organisation' },
  { id: 'calculator', label: 'Mathématiques' },
  { id: 'music', label: 'Musique' },
  { id: 'book', label: 'Littérature' },
  { id: 'flask', label: 'Chimie / Physique' },
  { id: 'compass', label: 'Orientation' },
  { id: 'code', label: 'Informatique' },
  { id: 'languages', label: 'Langues' },
  { id: 'palette', label: 'Arts' },
];
