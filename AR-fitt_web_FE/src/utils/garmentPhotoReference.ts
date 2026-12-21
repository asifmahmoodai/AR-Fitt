type Crop = readonly [left: number, top: number, width: number, height: number];

type GarmentPhotoReference = {
  panel?: Crop;
  fabric: Crop;
  sleeves?: 'short' | 'long';
  repeat: number;
  fabricBlur?: number;
  outline?: readonly (readonly [number, number])[];
  backdropGray?: number;
  vest?: boolean;
  pants?: boolean;
  cut?: 'stand collar';
  sharedCollaredShirt?: boolean;
  sleeveColor?: string;
  collarColor?: string;
  ribbing?: readonly [base: string, stripe: string];
  panelFade?: number;
};

const graphicTee = {
  sleeves: 'short',
  repeat: 1,
  backdropGray: 68,
  outline: [[.22,.15],[.33,.10],[.40,.08],[.46,.10],[.57,.10],[.63,.08],[.72,.12],[.83,.16],
    [.91,.23],[.93,.34],[.92,.39],[.84,.42],[.77,.42],[.77,.53],[.77,.68],[.79,.82],
    [.80,.88],[.73,.91],[.26,.91],[.20,.88],[.22,.81],[.24,.67],[.24,.53],[.24,.42],
    [.17,.42],[.09,.40],[.08,.37],[.08,.30],[.11,.22],[.15,.18]],
} as const;

const chipReference: GarmentPhotoReference = {
  ...graphicTee, panel: [.26,.21,.50,.61], fabric: [.28,.65,.14,.13],
    sharedCollaredShirt: true,
};

// Coordinates are in the saved source image. Match the image ID so replacing
// a product photo does not apply the old crop to the new image.
const references: Readonly<Record<string, GarmentPhotoReference | undefined>> = {
  // Zipper Hoodies. The pink Parachute Jacket has its own image record.
  '2f3c2346-403d-4ff9-9ecd-3bf822309f5b': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 2,
    panel: [.29,.35,.38,.43], fabric: [.33,.52,.13,.15],
  },
  '1093520e-5bec-4d5d-8b34-7ef22c368277': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 1,
    panel: [.40,.29,.28,.54], fabric: [.46,.48,.10,.16],
  },
  'e241ab92-fa57-4f68-be34-b5f1b0474e17': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 3, collarColor: '#c3a887',
    panel: [.30,.24,.43,.62], fabric: [.32,.47,.16,.17],
  },
  '64d60fd6-5f43-444a-99ef-dd74ac5839eb': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 2,
    panel: [.28,.22,.42,.60], fabric: [.33,.42,.13,.15],
  },
  'ce777722-51f9-483a-845a-b2ad7049b7da': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 3,
    panel: [.27,.32,.45,.46], fabric: [.33,.52,.15,.14],
  },
  // Warsaw Jackets. This Parachute Jacket is the full-sleeved Gucci listing.
  'b60af4c0-416a-4e21-863f-7ff501cc79a3': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 1,
    panel: [.19,.24,.60,.47], fabric: [.28,.34,.11,.14], ribbing: ['#4b697b', '#d5c298'],
  },
  'bd11afdf-8c3d-4bd0-bcc9-a6977fd21716': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 2, sleeveColor: '#303030',
    panel: [.23,.20,.54,.63], fabric: [.30,.44,.14,.20],
  },
  '101969bd-b978-4061-99f3-a8c093325dcb': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 1, sleeveColor: '#202936',
    panel: [.33,.26,.33,.59], fabric: [.36,.34,.10,.18], ribbing: ['#202936', '#e1e1df'],
  },
  'b8adcbbb-76bd-4da6-8f57-2f76d4c8d8ea': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 2,
    panel: [.21,.21,.57,.60], fabric: [.26,.42,.17,.18],
  },
  '693c9f98-2aba-4ac6-97e8-2faebfe2118c': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 1,
    panel: [.28,.32,.43,.39], fabric: [.36,.47,.10,.15],
  },
  // Under Shirts. Key the dark Round-neck Shirt by image to distinguish it
  // from the white shirt with the same name.
  '1e6b9201-e0c0-49d2-be84-aba34b4dff9c': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 1,
    panel: [.25,.24,.50,.61], fabric: [.35,.45,.16,.16],
  },
  '9ee8248a-dad4-49b1-9282-2963abfc0fda': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 1, collarColor: '#172b37',
    panel: [.23,.32,.56,.57], fabric: [.35,.51,.19,.16],
  },
  'f1455850-65b5-48e8-b322-07057d41eabf': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 3,
    panel: [.25,.22,.52,.63], fabric: [.34,.50,.22,.20],
  },
  '6f712318-74a4-4261-9375-0ac7c0bb7c9c': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 1,
    panel: [.28,.21,.40,.61], fabric: [.30,.57,.15,.16],
  },
  'f4b9293e-24a0-4779-bad9-6f6c3c5b8404': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 1,
    panel: [.25,.22,.48,.62], fabric: [.35,.49,.19,.16],
  },
  '92db0ccc-31a4-452c-8b63-bbcaff2cf26c': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 1,
    panel: [.27,.28,.49,.57], fabric: [.36,.53,.17,.18],
  },
  'ed6169ce-247b-4108-8e73-336bd51c0b05': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 4, collarColor: '#282b31',
    panel: [.26,.31,.52,.60], fabric: [.33,.44,.18,.20],
  },
  '57204a60-dee5-4482-a93c-513ed6d4c1b0': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 1, collarColor: '#262831',
    panel: [.27,.30,.47,.55], fabric: [.28,.51,.16,.19],
  },
  'cc7ccf07-1384-4f45-ac16-36fdb93a323a': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 1, collarColor: '#d7cca4',
    panel: [.26,.23,.47,.50], fabric: [.36,.54,.15,.14],
  },
  '7eb46b0e-f59f-41f8-ab06-14b7b429c0be': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 1,
    panel: [.22,.29,.60,.56], fabric: [.29,.60,.19,.17],
  },
  // Plain white Round-neck Shirt in Shirts (another listing shares its name).
  '41c1b7a8-9e83-4a7b-abba-ac4cf94acce7': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 1, panel: [.27,.28,.50,.49], fabric: [.39,.42,.17,.19],
    outline: [[.31,.21],[.45,.20],[.50,.22],[.56,.20],[.70,.21],[.85,.24],[.99,.28],[.99,.36],
      [.96,.39],[.86,.40],[.84,.43],[.86,.59],[.89,.76],[.93,.83],[.68,.81],[.43,.79],[.04,.79],
      [.10,.69],[.13,.56],[.16,.44],[.14,.40],[.06,.38],[.03,.36],[.03,.30],[.06,.26]],
  },
  '86a66bf7-7bd5-4cc0-9645-d125e678b947': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 3, backdropGray: 68,
    panel: [.22,.35,.56,.48], fabric: [.38,.57,.21,.17],
    outline: [[.12,.17],[.18,.11],[.29,.08],[.32,.17],[.38,.23],[.46,.26],[.57,.26],[.63,.23],
      [.68,.17],[.69,.09],[.78,.11],[.83,.16],[.90,.22],[.83,.27],[.80,.27],[.79,.43],
      [.79,.58],[.82,.74],[.84,.90],[.53,.88],[.38,.89],[.11,.87],[.14,.76],[.15,.60],
      [.17,.43],[.18,.29],[.14,.28],[.12,.22]],
  },
  '2a407b4e-1b73-43b3-b9eb-355952178080': {
    sharedCollaredShirt: true, sleeves: 'short', repeat: 3, backdropGray: 229,
    panel: [.27,.27,.46,.57], fabric: [.31,.56,.26,.22],
    outline: [[.31,.15],[.39,.11],[.45,.13],[.52,.15],[.57,.11],[.62,.09],[.69,.09],[.78,.13],
      [.87,.17],[.97,.22],[.94,.29],[.89,.34],[.84,.36],[.80,.34],[.78,.38],[.81,.59],[.84,.74],
      [.86,.85],[.72,.88],[.54,.89],[.23,.90],[.22,.83],[.23,.65],[.23,.45],[.22,.39],
      [.14,.43],[.12,.40],[.10,.36],[.09,.31],[.16,.25],[.24,.20]],
  },
  '38b00c45-05d0-4723-9c60-a0e016f00a6b': {
    sharedCollaredShirt: true, sleeves: 'long', repeat: 3,
    panel: [.28,.18,.43,.65], fabric: [.41,.61,.18,.18],
    outline: [[.39,.13],[.45,.12],[.52,.14],[.61,.13],[.65,.15],[.69,.15],[.72,.21],[.72,.26],
      [.77,.33],[.81,.39],[.88,.54],[.80,.60],[.74,.54],[.67,.43],[.66,.49],[.66,.67],
      [.70,.83],[.70,.96],[.52,.97],[.20,.96],[.21,.88],[.25,.76],[.27,.61],[.28,.48],
      [.28,.40],[.24,.48],[.19,.55],[.13,.64],[.04,.58],[.09,.49],[.15,.37],[.20,.28],[.23,.22],[.31,.17]],
  },
  // Checkeered Shirt: exclude the patterned carpet, keep the blue plaid.
  '54dd47b3-1beb-4fb3-9edc-65ddb9ed92db': {
    panel: [.30, .38, .38, .43], fabric: [.29, .63, .17, .15], sleeves: 'short', repeat: 5,
  },
  // Fainted Grey Shirt: preserve the front detail, but filter the repeated
  // micro-check on the curved sleeve UVs to avoid false stripes.
  'db806b46-4841-470e-b7ed-0da05ccd318e': {
    panel: [.25, .24, .48, .61], fabric: [.29, .36, .075, .077], sleeves: 'long', repeat: 7, fabricBlur: 1.5,
  },
  // Every day Casual Shirt: sample away from the blanket and folded cuffs.
  'f0053018-d5cd-4df4-a2e7-9872cb25b15e': {
    panel: [.29, .29, .44, .45], fabric: [.61, .35, .14, .15], sleeves: 'long', repeat: 5,
  },
  // Summer Casual Shirt: keep the navy and tan block size and photographed placket.
  '00303ae5-8c6e-40bf-bd58-20fb8bf1d879': {
    panel: [.24, .25, .48, .55], fabric: [.24, .40, .20, .23], sleeves: 'long', repeat: 4,
  },
  // Fabric Style Shirt: keep the olive cloth, buttons and chest detail.
  '8152c37e-729f-4eb7-98d9-cf21d86216f6': {
    panel: [.30, .26, .39, .55], fabric: [.40, .45, .13, .15], sleeves: 'long', repeat: 1,
  },
  // Black Box Shirt: charcoal plaid on fabric, clear of the silver backdrop.
  'cdc5d2b9-6a34-4dca-b617-b244166582bd': {
    panel: [.26, .32, .49, .50], fabric: [.29, .51, .16, .19], sleeves: 'short', repeat: 5,
    outline: [[.42,.19],[.60,.19],[.67,.24],[.78,.27],[.85,.34],[.92,.39],[.97,.52],[.82,.61],
      [.77,.54],[.79,.68],[.85,.80],[.74,.85],[.59,.88],[.43,.86],[.31,.83],[.19,.77],[.24,.62],
      [.25,.52],[.19,.55],[.18,.60],[.09,.61],[.06,.56],[.10,.43],[.17,.36],[.29,.28],[.39,.25]],
  },
  // Grey Box Shirt: light vertical stripes, buttons and chest pocket.
  '6414ce52-c12c-49d7-84ce-d22691e41df1': {
    panel: [.24, .34, .53, .54], fabric: [.29, .47, .15, .21], sleeves: 'short', repeat: 5,
    outline: [[.47,.22],[.59,.23],[.61,.26],[.76,.30],[.88,.35],[.96,.37],[.95,.43],[.91,.48],
      [.84,.47],[.82,.45],[.83,.61],[.86,.78],[.90,.89],[.76,.92],[.59,.94],[.43,.93],[.26,.91],
      [.13,.88],[.17,.72],[.20,.57],[.20,.44],[.15,.48],[.06,.46],[.06,.41],[.13,.36],[.25,.31],[.43,.27]],
  },
  // Checkers Shirt: regular navy-blue checks and a short sleeve.
  'd73f7d85-3445-40a3-917f-f2077596d2a4': {
    panel: [.25, .38, .50, .45], fabric: [.28, .53, .17, .17], sleeves: 'short', repeat: 5,
    outline: [[.47,.22],[.61,.22],[.65,.25],[.80,.29],[.88,.34],[.93,.53],[.85,.56],[.84,.60],
      [.78,.58],[.76,.74],[.74,.85],[.61,.86],[.48,.86],[.36,.84],[.26,.85],[.15,.82],[.15,.72],
      [.17,.58],[.17,.54],[.10,.57],[.04,.52],[.11,.37],[.16,.31],[.36,.27],[.43,.25]],
  },
  // Lines Dress Shirt: include the buttons and pocket on the striped front.
  '0c3dbcf4-5706-4f5a-bbcc-934db89a2052': {
    panel: [.29, .26, .41, .56], fabric: [.30, .48, .13, .18], sleeves: 'short', repeat: 6,
    outline: [[.41,.09],[.53,.09],[.56,.12],[.59,.16],[.69,.20],[.76,.25],[.82,.28],[.90,.36],
      [.83,.42],[.79,.46],[.72,.40],[.71,.49],[.72,.61],[.74,.73],[.75,.80],[.69,.85],
      [.58,.90],[.46,.91],[.35,.88],[.26,.84],[.17,.81],[.19,.72],[.21,.58],[.22,.48],
      [.22,.39],[.17,.42],[.13,.45],[.09,.41],[.09,.37],[.16,.30],[.27,.22],[.36,.18]],
  },
  // Parachute Hoodie: preserve the zipper, quilting and the tan collar lining.
  '172f105e-8555-4acf-bae5-1c29e8311198': {
    panel: [.39, .40, .30, .36], fabric: [.35, .48, .13, .19], sleeves: 'long', repeat: 3,
    outline: [[.43,.34],[.56,.31],[.66,.37],[.74,.40],[.79,.46],[.85,.56],[.94,.74],[.83,.76],
      [.79,.72],[.74,.60],[.74,.76],[.69,.77],[.51,.78],[.35,.76],[.32,.74],[.32,.57],
      [.24,.64],[.16,.71],[.09,.71],[.05,.68],[.17,.54],[.27,.46],[.35,.40],[.43,.38]],
  },
  // Jungle Felece Hoodie: cream fleece, blue neckline trim and kangaroo pocket.
  'c51fffbf-c43e-48be-b665-4fe53bcec0ad': {
    panel: [.29, .28, .37, .59], fabric: [.28, .52, .14, .12], sleeves: 'long', repeat: 1,
    backdropGray: 68,
    outline: [[.35,.25],[.40,.29],[.48,.28],[.53,.25],[.57,.29],[.65,.30],[.70,.32],[.76,.42],
      [.80,.53],[.91,.78],[.92,.85],[.78,.89],[.73,.84],[.71,.88],[.55,.90],[.38,.89],
      [.23,.88],[.20,.91],[.09,.88],[.12,.77],[.16,.62],[.20,.48],[.23,.40],[.27,.36],[.33,.34]],
  },
  // No Zip Hoodie: navy fleece, ribbed hem and uninterrupted pocket front.
  '83abc77f-9fec-426b-9cd3-1fe9a66ad0b8': {
    panel: [.32, .40, .43, .49], fabric: [.36, .44, .16, .19], sleeves: 'long', repeat: 1,
    backdropGray: 229,
    outline: [[.40,.29],[.50,.31],[.61,.28],[.68,.33],[.75,.36],[.80,.40],[.82,.47],
      [.85,.53],[.87,.60],[.89,.67],[.88,.74],[.86,.80],[.85,.87],[.83,.90],[.75,.90],
      [.60,.91],[.43,.90],[.22,.90],[.22,.85],[.18,.85],[.15,.81],[.12,.75],[.11,.67],
      [.12,.60],[.14,.53],[.17,.46],[.23,.41],[.30,.36],[.36,.34]],
  },
  // Jeans Jacket: preserve the faded chest, pockets and button row.
  '6b2ac4c9-63f9-4953-9704-ab52ec94c51b': {
    panel: [.28, .29, .44, .50], fabric: [.19, .48, .13, .17], sleeves: 'long', repeat: 1,
    backdropGray: 68,
    outline: [[.40,.14],[.52,.10],[.62,.12],[.66,.18],[.77,.23],[.86,.29],[.90,.38],
      [.92,.55],[.90,.72],[.81,.79],[.69,.87],[.63,.89],[.55,.82],[.37,.79],[.33,.90],
      [.28,.91],[.22,.87],[.19,.80],[.12,.74],[.09,.66],[.08,.51],[.10,.37],[.17,.30],[.32,.19]],
  },
  // Versace Parachute Jacket: use the sleeveless cut for this image only.
  '558c1c0b-d689-490a-b087-908808a26402': {
    panel: [.25, .35, .49, .52], fabric: [.21, .64, .15, .16], sleeves: 'long', repeat: 1, vest: true,
    outline: [[.28,.30],[.40,.28],[.48,.31],[.62,.28],[.72,.31],[.76,.34],[.69,.43],
      [.75,.56],[.81,.71],[.86,.88],[.88,.90],[.59,.90],[.35,.90],[.04,.91],[.07,.78],
      [.12,.65],[.17,.54],[.18,.48],[.20,.45],[.14,.39],[.14,.37]],
  },
  // Puffer with Hoodie: retain the diamond quilting and dark center zip.
  '615f5cc5-e385-4102-b84e-4bffb693d90e': {
    panel: [.30, .30, .38, .55], fabric: [.32, .47, .16, .20], sleeves: 'long', repeat: 2,
    outline: [[.30,.27],[.51,.27],[.58,.25],[.63,.31],[.71,.36],[.79,.43],[.87,.52],[.93,.61],
      [.96,.69],[.91,.71],[.86,.72],[.82,.67],[.79,.60],[.75,.53],[.71,.50],[.76,.66],
      [.80,.82],[.77,.89],[.66,.92],[.45,.91],[.22,.90],[.18,.88],[.18,.79],[.21,.65],[.22,.50],
      [.17,.54],[.14,.64],[.13,.71],[.09,.72],[.04,.70],[.02,.67],[.03,.58],[.06,.49],[.13,.42],[.22,.34]],
  },
  // Raincoat Style Jacket: keep the yellow shell and dark pocket zippers.
  '57f65a5b-093d-4012-99a6-0db1490d7267': {
    panel: [.27, .43, .53, .48], fabric: [.32, .53, .13, .12], sleeves: 'long', repeat: 1,
    outline: [[.36,.34],[.47,.35],[.57,.33],[.64,.35],[.73,.39],[.83,.45],[.90,.53],[.99,.65],
      [.99,.85],[.94,.89],[.86,.79],[.80,.70],[.77,.70],[.78,.84],[.76,.89],[.65,.93],[.44,.93],
      [.18,.93],[.08,.92],[.07,.85],[.09,.70],[.10,.61],[.07,.65],[.02,.69],[.01,.63],[.01,.57],
      [.05,.50],[.12,.45],[.24,.39]],
  },
  // Two Shades Parachute: keep the pale zipper, blue quilting and lined collar.
  '22a9f391-3576-401b-8243-5da5a8c70d3d': {
    panel: [.26, .26, .50, .61], fabric: [.30, .40, .13, .22], sleeves: 'long', repeat: 1,
    outline: [[.37,.14],[.51,.18],[.60,.19],[.69,.14],[.77,.15],[.84,.20],[.91,.30],[.95,.40],
      [.97,.51],[.98,.70],[.96,.90],[.92,.92],[.83,.91],[.79,.87],[.80,.72],[.79,.68],[.76,.74],
      [.76,.82],[.68,.87],[.55,.88],[.50,.84],[.42,.87],[.29,.87],[.23,.84],[.20,.76],
      [.19,.82],[.17,.92],[.12,.95],[.05,.95],[.03,.89],[.05,.75],[.07,.60],[.09,.46],[.12,.35],
      [.15,.27],[.24,.20],[.30,.16]],
  },
  // Shorts: register the actual waistband, fly, pockets and hems by image ID.
  '78cc3569-cc06-4298-96af-ca4dc22f1610': {
    pants: true, fabric: [.23,.38,.12,.11], repeat: 1,
    outline: [[.23,.16],[.69,.16],[.73,.26],[.76,.49],[.79,.65],[.43,.65],
      [.40,.47],[.37,.65],[.16,.64],[.18,.45],[.20,.29]],
  },
  '9d4107c9-f33d-4eb2-8695-efc39e92aa8b': {
    pants: true, fabric: [.25,.51,.10,.10], repeat: 1,
    outline: [[.31,.37],[.51,.39],[.72,.36],[.79,.43],[.89,.57],[.95,.66],[.94,.76],
      [.76,.83],[.65,.84],[.52,.73],[.43,.86],[.22,.80],[.08,.74],[.14,.62],[.22,.48]],
  },
  '38b95364-9022-4b01-bff0-966b0cf71490': {
    pants: true, fabric: [.21,.32,.11,.10], repeat: 1,
    outline: [[.16,.14],[.43,.15],[.59,.16],[.84,.13],[.87,.27],[.92,.49],[.93,.69],
      [.74,.80],[.62,.79],[.46,.79],[.40,.87],[.28,.81],[.09,.70],[.11,.53],[.14,.34]],
  },
  'b2a7391f-365a-4ab1-9737-3cdad27aadde': {
    pants: true, fabric: [.28,.33,.12,.12], repeat: 1,
    outline: [[.19,.24],[.40,.25],[.63,.20],[.71,.28],[.78,.39],[.91,.59],[.70,.67],
      [.57,.68],[.51,.60],[.46,.71],[.24,.69],[.04,.64],[.09,.48],[.14,.35]],
  },
  '01e633ca-a79f-4776-8789-27bc1afc7ad3': {
    pants: true, fabric: [.25,.38,.13,.12], repeat: 1,
    outline: [[.20,.25],[.42,.30],[.70,.29],[.81,.24],[.89,.36],[.97,.58],[.99,.76],
      [.66,.81],[.56,.76],[.42,.85],[.28,.79],[.04,.75],[.09,.54],[.13,.39]],
  },
  '6f4ef4e5-37bb-4844-89ae-97a9d8aef854': {
    pants: true, fabric: [.22,.70,.12,.13], repeat: 1,
    outline: [[.18,.13],[.81,.13],[.83,.18],[.80,.32],[.80,.46],[.78,.66],[.76,.88],
      [.61,.89],[.58,.76],[.56,.64],[.52,.54],[.49,.51],[.46,.55],[.42,.63],[.40,.75],
      [.35,.90],[.16,.90],[.16,.71],[.16,.51],[.17,.35],[.17,.22]],
  },
  '2a936558-8b22-4037-b7c3-66fe75b45b25': {
    pants: true, fabric: [.25,.62,.12,.14], repeat: 1,
    outline: [[.35,.14],[.76,.16],[.78,.27],[.79,.45],[.80,.61],[.82,.74],[.84,.82],
      [.62,.82],[.60,.69],[.58,.57],[.54,.45],[.51,.34],[.47,.38],[.44,.48],[.41,.60],
      [.38,.78],[.20,.79],[.21,.70],[.24,.58],[.27,.46],[.30,.33],[.32,.23]],
  },
  '852326d6-7bd1-4f93-87b2-eb2461f9ba96': {
    pants: true, fabric: [.22,.52,.11,.16], repeat: 1,
    outline: [[.35,.12],[.47,.13],[.55,.11],[.65,.12],[.71,.20],[.74,.33],[.80,.47],
      [.86,.61],[.96,.82],[.78,.84],[.71,.73],[.65,.60],[.58,.47],[.52,.36],[.49,.32],
      [.45,.36],[.41,.47],[.37,.60],[.31,.71],[.27,.83],[.11,.81],[.14,.68],[.18,.56],
      [.21,.42],[.24,.28],[.28,.19]],
  },
  'a5fe3092-5886-4cea-9a3c-e597e3f53394': {
    pants: true, fabric: [.27,.54,.10,.16], repeat: 1,
    outline: [[.22,.03],[.73,.04],[.73,.17],[.71,.30],[.69,.46],[.67,.60],[.65,.75],
      [.63,.95],[.51,.95],[.49,.81],[.48,.68],[.47,.55],[.46,.39],[.44,.39],[.42,.56],
      [.41,.70],[.40,.82],[.39,.95],[.29,.96],[.27,.82],[.25,.68],[.24,.53],[.22,.40],[.22,.22]],
  },
  '2faff527-3569-42a7-a85c-909f52fa2da3': {
    pants: true, fabric: [.25,.45,.15,.16], repeat: 1,
    outline: [[.35,.07],[.44,.09],[.56,.09],[.69,.07],[.76,.14],[.80,.29],[.83,.46],
      [.89,.62],[.94,.87],[.67,.87],[.62,.73],[.58,.57],[.55,.43],[.54,.32],[.51,.28],
      [.48,.35],[.43,.47],[.39,.61],[.34,.75],[.31,.88],[.08,.86],[.11,.75],[.16,.61],
      [.19,.48],[.23,.34],[.24,.23],[.29,.13]],
  },
  // The chest mark is taken from the photographed striped shirt.
  'e4767896-fee4-49c9-b7de-44d07356d05f': {
    panel: [.27,.34,.43,.49], fabric: [.25,.50,.19,.17], sleeves: 'long', repeat: 4,
    sharedCollaredShirt: true,
    outline: [[.35,.27],[.47,.28],[.58,.27],[.68,.33],[.79,.38],[.83,.45],[.86,.57],[.89,.70],
      [.96,.83],[.82,.86],[.78,.80],[.76,.68],[.73,.55],[.72,.51],[.72,.83],[.59,.85],[.38,.84],
      [.19,.82],[.20,.71],[.22,.57],[.23,.47],[.18,.49],[.13,.60],[.11,.70],[.09,.81],
      [.01,.82],[.01,.76],[.04,.64],[.07,.53],[.13,.43],[.22,.36],[.31,.31]],
  },
  '150bdadc-b197-4d2d-9383-c1ddeaf8be32': {
    panel: [.34,.33,.32,.35], fabric: [.38,.48,.11,.13], sleeves: 'long', repeat: 1,
    sharedCollaredShirt: true,
    outline: [[.42,.29],[.49,.31],[.55,.29],[.63,.31],[.70,.35],[.76,.44],[.81,.53],[.85,.60],
      [.85,.64],[.81,.65],[.78,.64],[.72,.57],[.68,.51],[.66,.56],[.65,.67],[.35,.67],
      [.33,.61],[.32,.52],[.30,.51],[.24,.57],[.19,.62],[.13,.64],[.09,.63],[.10,.58],
      [.15,.51],[.19,.42],[.25,.36],[.32,.32]],
  },
  'b1e10a78-bacd-4701-a7e9-4bfbf0b21569': {
    panel: [.36,.23,.29,.65], fabric: [.40,.49,.12,.17], sleeves: 'short', repeat: 1, sleeveColor: '#c5b2af',
    sharedCollaredShirt: true,
    outline: [[.35,.12],[.40,.09],[.44,.03],[.47,.06],[.49,.10],[.54,.12],[.58,.07],[.62,.12],
      [.70,.13],[.75,.17],[.78,.22],[.76,.32],[.74,.37],[.70,.37],[.69,.35],[.69,.58],
      [.70,.88],[.70,.91],[.49,.92],[.33,.91],[.34,.75],[.34,.59],[.35,.39],[.32,.39],
      [.29,.40],[.26,.32],[.25,.23],[.30,.17]],
  },
  // Both blue listings use the same chip artwork, with distinct photo records.
  '8472fda6-d84d-466f-877a-5130bcb4a0dc': chipReference,
  'c7fb2baf-0c77-4937-a2c1-9c28f62e6499': chipReference,
  '4fcfcb4e-1fa0-4355-9f9c-ac31a6346371': {
    ...graphicTee, panel: [.27,.19,.46,.63], fabric: [.30,.62,.16,.13],
    sharedCollaredShirt: true,
  },
  '1cdb6434-bfab-4f63-91c4-2f32c6bf75b2': {
    ...graphicTee, panel: [.25,.23,.50,.61], fabric: [.31,.66,.15,.13],
    sharedCollaredShirt: true,
  },
  '1fe69fe2-90f9-4052-9d48-da745cc33da0': {
    panel: [.37,.24,.32,.50], fabric: [.41,.61,.12,.12], sleeves: 'long', repeat: 1, backdropGray: 229, cut: 'stand collar',
    sharedCollaredShirt: true,
    outline: [[.49,.09],[.54,.10],[.61,.11],[.65,.10],[.68,.18],[.72,.24],[.77,.33],[.81,.45],
      [.84,.59],[.88,.73],[.91,.87],[.91,.89],[.84,.91],[.82,.87],[.77,.70],[.73,.59],
      [.70,.51],[.69,.61],[.70,.76],[.68,.78],[.35,.77],[.36,.66],[.37,.54],[.37,.46],
      [.32,.56],[.25,.66],[.20,.73],[.12,.79],[.10,.81],[.08,.78],[.09,.73],[.15,.59],
      [.24,.47],[.33,.34],[.40,.27],[.45,.20]],
  },
  'cccd44ba-a9b9-4905-a520-f1949177f65e': {
    // The photographed sleeve lies across the torso. Project the neckline
    // and shoulders only so the folded cuff is not painted onto the chest.
    panel: [.32,.22,.32,.53], fabric: [.45,.42,.14,.16], sleeves: 'long', repeat: 2, panelFade: .42,
    sharedCollaredShirt: true,
    outline: [[.22,.15],[.35,.17],[.41,.17],[.48,.16],[.54,.17],[.65,.18],[.71,.22],[.75,.29],
      [.82,.41],[.88,.53],[.93,.66],[.96,.76],[.84,.80],[.80,.77],[.73,.65],[.68,.55],
      [.66,.69],[.65,.79],[.63,.81],[.52,.81],[.35,.79],[.23,.79],[.10,.77],[.09,.72],
      [.10,.62],[.12,.54],[.11,.45],[.06,.37],[.06,.28],[.10,.21],[.16,.17]],
  },
};

// The three demo records point to bundled front-view model photos.
const demoTeeReference: GarmentPhotoReference = {
  sharedCollaredShirt: true, sleeves: 'short', repeat: 1, fabric: [.39,.49,.18,.21], panel: [.31,.36,.39,.54],
};

function getGarmentPhotoReference(url: string) {
  const path = url.split(/[?#]/, 1)[0];
  if (/(?:^|\/)product_images\/[123]\.jpg$/.test(path)) return demoTeeReference;
  const imageId = path.split('/').pop();
  return imageId ? references[imageId] : undefined;
}

export function getCatalogCollaredShirt(photos: readonly string[]) {
  for (const url of photos) {
    const reference = getGarmentPhotoReference(url);
    if (reference?.sharedCollaredShirt) return { url, sleeves: reference.sleeves };
  }
}

export async function loadCollaredShirtOverlay(photos: readonly string[], signal: AbortSignal, sleeveOverride?: 'short' | 'long') {
  const shirt = getCatalogCollaredShirt(photos);
  if (!shirt) return;
  const photo = await loadGarmentPhotoReference([shirt.url], signal, false);
  if (!photo || signal.aborted) return;
  const short = (sleeveOverride ?? shirt.sleeves) === 'short';
  const canvas = document.createElement('canvas');
  canvas.width = short ? 528 : 640;
  canvas.height = 480;
  const context = canvas.getContext('2d');
  if (!context) return;
  const outline = new Path2D(short
    ? 'M202 25 Q264 16 326 25 Q375 31 414 65 Q465 89 503 186 L448 217 L410 171 Q401 243 414 337 L411 443 Q263 461 117 443 L114 337 Q127 243 118 171 L80 217 L25 186 Q63 89 114 65 Q153 31 202 24 Z'
    : 'M258 25 Q320 16 382 25 Q435 31 470 70 Q516 110 550 188 L621 354 Q638 386 603 399 L571 411 Q548 407 539 385 L467 263 L460 348 L467 443 Q320 461 173 443 L180 348 L173 263 L101 385 Q92 407 69 411 L37 399 Q2 386 19 354 L90 188 Q124 110 170 70 Q205 31 258 24 Z');
  context.clip(outline);
  const bandHeight = canvas.height / photo.repeat;
  for (let band = 0; band < photo.repeat; band++) {
    context.drawImage(photo.tile, 0, band * bandHeight, canvas.width, bandHeight);
  }
  const center = canvas.width / 2;
  context.drawImage(photo.panel, center - 137, 60, 274, 370);
  if (photo.sleeveColor) {
    context.fillStyle = photo.sleeveColor;
    if (short) {
      context.fill(new Path2D('M132 56 L118 171 L80 217 L0 198 L0 67 Z M396 56 L410 171 L448 217 L528 198 L528 67 Z'));
    } else {
      context.fill(new Path2D('M185 60 L173 263 L102 419 L0 419 L0 65 Z M455 60 L467 263 L538 419 L640 419 L640 65 Z'));
    }
  }
  context.save();
  context.translate(center, 0);
  context.fillStyle = 'rgba(0, 0, 0, 0.11)';
  context.fillRect(-7, 69, 14, 376);
  const collar = new Path2D('M-61 25 Q0 18 61 25 L52 50 L0 64 L-52 50 Z M-60 26 L-15 56 L-44 93 L-76 46 Z M60 26 L15 56 L44 93 L76 46 Z');
  context.fillStyle = photo.collarColor ?? photo.sleeveColor ?? 'rgba(0, 0, 0, 0.22)';
  context.fill(collar);
  context.restore();
  context.fillStyle = 'rgba(0, 0, 0, 0.12)';
  if (!short) {
    const cuffs = new Path2D('M13 358 L103 384 L99 418 L11 407 Z M627 358 L537 384 L541 418 L629 407 Z');
    if (photo.ribbing) {
      cuffs.addPath(new Path2D('M170 414 H470 V466 H170 Z'));
      context.fillStyle = photo.ribbing[0];
      context.fill(cuffs);
      context.clip(cuffs);
      context.fillStyle = photo.ribbing[1];
      context.fillRect(0, 386, canvas.width, 5);
      context.fillRect(0, 397, canvas.width, 5);
      context.fillRect(0, 429, canvas.width, 5);
      context.fillRect(0, 441, canvas.width, 5);
    } else context.fill(cuffs);
  }
  return canvas;
}

export async function loadOutlinedGarmentPhoto(photos: readonly string[], signal: AbortSignal) {
  for (const url of photos) {
    if (signal.aborted) return;
    const reference = getGarmentPhotoReference(url);
    const outline = reference?.outline;
    if (!outline) continue;
    try {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = url;
      await image.decode();
      if (signal.aborted) return;
      const xs = outline.map(([x]) => x);
      const ys = outline.map(([, y]) => y);
      const left = Math.min(...xs), top = Math.min(...ys);
      const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
      const scale = Math.min(1, 768 / Math.max(width * image.naturalWidth, height * image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(width * image.naturalWidth * scale);
      canvas.height = Math.ceil(height * image.naturalHeight * scale);
      const context = canvas.getContext('2d');
      if (!context) return;
      context.beginPath();
      outline.forEach(([x, y], index) => {
        const px = (x - left) / width * canvas.width;
        const py = (y - top) / height * canvas.height;
        if (index === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      });
      context.closePath();
      context.clip();
      context.drawImage(image, left * image.naturalWidth, top * image.naturalHeight,
        width * image.naturalWidth, height * image.naturalHeight, 0, 0, canvas.width, canvas.height);
      const gray = reference?.backdropGray;
      if (gray !== undefined) {
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const { data } = pixels;
        for (let i = 0; i < data.length; i += 4) {
          const delta = Math.max(Math.abs(data[i] - gray), Math.abs(data[i + 1] - gray), Math.abs(data[i + 2] - gray));
          data[i + 3] *= Math.min(1, Math.max(0, (delta - 6) / 10));
        }
        context.putImageData(pixels, 0, 0);
      }
      return canvas;
    } catch {
      // Unreadable photos can still fall back to the automatic cutout.
    }
  }
}

function cropShirtPhoto(image: HTMLImageElement, crop: Crop, width: number, height: number, blur = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return;
  const [left, top, cropWidth, cropHeight] = crop;
  // Sample past the crop edge so a filtered fabric tile stays opaque.
  const bleed = Math.ceil(blur * 3);
  const dx = bleed * cropWidth / width;
  const dy = bleed * cropHeight / height;
  if (blur) context.filter = `blur(${blur}px)`;
  context.drawImage(image, (left - dx) * image.naturalWidth, (top - dy) * image.naturalHeight,
    (cropWidth + 2 * dx) * image.naturalWidth, (cropHeight + 2 * dy) * image.naturalHeight,
    -bleed, -bleed, width + 2 * bleed, height + 2 * bleed);
  return { canvas, context };
}

export async function loadGarmentPhotoReference(photos: readonly string[], signal: AbortSignal, pants: boolean) {
  for (const url of photos) {
    if (signal.aborted) return;
    const reference = getGarmentPhotoReference(url);
    if (!reference || Boolean(reference.pants) !== pants) continue;
    try {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = url;
      await image.decode();
      if (signal.aborted) return;
      const cloth = cropShirtPhoto(image, reference.fabric, 256, 256, reference.fabricBlur);
      const panel = pants && reference.outline ? flattenPantsPhoto(image, reference.outline)
        : reference.panel && cropShirtPhoto(image, reference.panel, 512, 768);
      if (!cloth || !panel) return;
      const { canvas, context } = panel;
      // Feather into the fabric on the sides of the skinned mesh.
      context.globalCompositeOperation = 'destination-in';
      const masks = [
        [context.createLinearGradient(0, 0, canvas.width, 0), .14, 1],
        [context.createLinearGradient(0, 0, 0, canvas.height), .10, reference.panelFade ?? 1],
      ] as const;
      for (const [gradient, edge, end] of masks) {
        gradient.addColorStop(0, 'transparent');
        gradient.addColorStop(edge, 'black');
        gradient.addColorStop(end - edge, 'black');
        gradient.addColorStop(end, 'transparent');
        context.fillStyle = gradient;
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      return { tile: cloth.canvas, panel: canvas, sleeves: reference.sleeves, repeat: reference.repeat,
        vest: reference.vest, cut: reference.cut, sleeveColor: reference.sleeveColor, collarColor: reference.collarColor,
        ribbing: reference.ribbing };
    } catch {
      // A missing or unreadable registered photo can still use the usual sampler.
    }
  }
}

// Stretch each photographed leg into one half of an atlas, ignoring the
// floor between the legs. The rig maps the halves back onto its bind pose.
function flattenPantsPhoto(image: HTMLImageElement, outline: NonNullable<GarmentPhotoReference['outline']>) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 768;
  const context = canvas.getContext('2d');
  if (!context) return;
  const ys = outline.map(([, y]) => y);
  const top = Math.min(...ys), height = Math.max(...ys) - top;
  const imageWidth = image.naturalWidth, imageHeight = image.naturalHeight;
  for (let row = 0; row < canvas.height; row++) {
    const y = top + (row + .5) / canvas.height * height;
    const crossings: number[] = [];
    outline.forEach(([x1, y1], i) => {
      const [x2, y2] = outline[(i + 1) % outline.length];
      if ((y1 > y) !== (y2 > y)) crossings.push(x1 + (y - y1) / (y2 - y1) * (x2 - x1));
    });
    crossings.sort((a, b) => a - b);
    if (crossings.length < 2) continue;
    const left = crossings[0], right = crossings[crossings.length - 1];
    const center = (left + right) / 2;
    const leftEnd = crossings.length >= 4 ? crossings[1] : center;
    const rightStart = crossings.length >= 4 ? crossings[crossings.length - 2] : center;
    for (const [part, start, end] of [[0, left, leftEnd], [1, rightStart, right]]) {
      const inset = (end - start) * .025;
      context.drawImage(image, (start + inset) * imageWidth, y * imageHeight,
        (end - start - 2 * inset) * imageWidth, 1, part * 256, row, 256, 1);
    }
  }
  return { canvas, context };
}
