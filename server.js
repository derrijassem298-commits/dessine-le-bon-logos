const express = require("express");
const { MongoClient } = require("mongodb");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.MONGODB_URI) {
  console.error("La variable MONGODB_URI manque dans Render.");
  process.exit(1);
}

const client = new MongoClient(process.env.MONGODB_URI);
const db = client.db("dessine_bon_logos");
const joueurs = db.collection("joueurs");
const sessions = new Map();

// Les validations sont conservées temporairement sur le serveur.
// Le navigateur ne peut donc pas simplement inventer une victoire.
const validationsDefis = new Map();

app.use(express.json({ limit: "5mb" }));
app.use(express.static(__dirname));

const logosAutorises = [
  "YouTube", "Samsung", "LEGO", "Burger King", "TikTok",
  "Snapchat", "Spotify", "Xbox", "Pepsi", "Instagram",
  "Copilot", "X", "YouTube Shorts", "KFC", "ChatGPT",
  "Calculatrice", "Disney+", "Starbucks", "Paramètres",
  "Plato", "Dropbox", "Google Agenda", "Roblox", "Minecraft",
  "Nintendo", "PlayStation", "Chrome", "Firefox", "WhatsApp",
  "Discord", "Twitch", "LinkedIn", "Pinterest", "Telegram",
  "Airbnb", "Adobe", "AliExpress", "Android", "Asus", "Canon",
  "Carrefour", "Chanel", "Converse", "Dell", "eBay", "Ferrari",
  "Gmail", "Huawei", "Lacoste", "Mastercard", "Mercedes-Benz",
  "Michelin", "NASA", "PayPal", "Renault", "Shell", "Visa",
  "Aston Martin", "Balenciaga", "Bentley", "Bugatti", "Cadillac",
  "Cartier", "Citroën", "Ducati", "Givenchy", "Lamborghini",
  "Louis Vuitton", "Maserati", "McLaren", "Mitsubishi",
  "Motorola", "Porsche", "Rolls-Royce", "Saint Laurent",
  "Škoda", "Subaru", "Tesla", "Tiffany & Co."
];

const avatarsAutorises = ["🎮", "🚀", "👦", "👧", "🐼", "🐱", "🐵"];

const couleursAutorisees = [
  "#7C3AED", "#2196F3", "#E91E63", "#4CAF50", "#FF9800"
];

function verifierConnexion(req, res, next) {
  const token = req.headers.authorization;

  if (!token || !sessions.has(token)) {
    return res.status(401).json({ erreur: "Tu dois être connecté." });
  }

  req.pseudoJoueur = sessions.get(token);
  next();
}

function imageValide(image) {
  return typeof image === "string" &&
    /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image) &&
    image.length <= 4000000;
}

// Date française fiable au format AAAA-MM-JJ.
function dateFrance() {
  const parties = new Intl.DateTimeFormat("fr-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const obtenir = type => parties.find(p => p.type === type).value;

  return `${obtenir("year")}-${obtenir("month")}-${obtenir("day")}`;
}

// LISTE DES DÉFIS
const defis = [
  {
    id: "soleil",
    type: "enigme",
    difficulte: "Facile",
    recompense: 50,
    question: "Je suis jaune et je brille dans le ciel. Qui suis-je ?",
    reponse: ["soleil"]
  },
  {
    id: "paysage",
    type: "dessin",
    difficulte: "Facile",
    recompense: 100,
    question: "Dessine un joli paysage avec un soleil et des montagnes !"
  },
  {
    id: "chat",
    type: "enigme",
    difficulte: "Facile",
    recompense: 120,
    question: "J'ai quatre pattes et je miaule. Qui suis-je ?",
    reponse: ["chat"]
  },
  {
    id: "manga",
    type: "dessin",
    difficulte: "Moyen",
    recompense: 200,
    question: "Dessine un personnage de manga !"
  },
  {
    id: "ville-futuriste",
    type: "dessin",
    difficulte: "Moyen",
    recompense: 250,
    question: "Dessine une ville futuriste !"
  },
  {
    id: "promesse",
    type: "enigme",
    difficulte: "Moyen",
    recompense: 300,
    question: "Je peux être cassé sans être touché. Qui suis-je ?",
    reponse: ["promesse"]
  },
  {
    id: "dragon-detaille",
    type: "dessin",
    difficulte: "Difficile",
    recompense: 450,
    question: "Dessine un dragon avec beaucoup de détails !"
  },
  {
    id: "chateau-fantastique",
    type: "dessin",
    difficulte: "Difficile",
    recompense: 500,
    question: "Dessine un château fantastique avec un paysage détaillé !"
  },
  {
    id: "moto",
    type: "cherche",
    difficulte: "Facile",
    recompense: 70,
    question: "Trouve et colorie la moto !",
    objet: "moto"
  },
  {
    id: "switch",
    type: "cherche",
    difficulte: "Facile",
    recompense: 70,
    question: "Trouve et colorie la Switch !",
    objet: "Switch"
  },
  {
    id: "goku",
    type: "dessin",
    difficulte: "Expert",
    recompense: 890,
    question: "Dessine Goku en Super Saiyan !"
  },
  {
    id: "naruto",
    type: "dessin",
    difficulte: "Difficile",
    recompense: 750,
    question: "Dessine Naruto en mode ermite !"
  },
  {
    id: "chat-chapeau",
    type: "dessin",
    difficulte: "Facile",
    recompense: 180,
    question: "Dessine un petit chat avec un chapeau !"
  },
  {
    id: "fusee",
    type: "dessin",
    difficulte: "Moyen",
    recompense: 320,
    question: "Dessine une fusée qui voyage dans l'espace !"
  },
  {
    id: "dragon-feu",
    type: "dessin",
    difficulte: "Expert",
    recompense: 950,
    question: "Dessine un dragon légendaire qui crache du feu !"
  },
  {
    id: "sonic",
    type: "dessin",
    difficulte: "Moyen",
    recompense: 350,
    question: "Dessine Sonic en pleine course !"
  },
  {
    id: "robot",
    type: "dessin",
    difficulte: "Difficile",
    recompense: 650,
    question: "Dessine un robot géant dans une ville !"
  },
  {
    id: "maison-nuages",
    type: "dessin",
    difficulte: "Facile",
    recompense: 160,
    question: "Dessine une maison dans les nuages !"
  },
  {
    id: "chateau-hante",
    type: "dessin",
    difficulte: "Expert",
    recompense: 850,
    question: "Dessine un château hanté avec plein de détails !"
  },
  {
    id: "requin",
    type: "dessin",
    difficulte: "Moyen",
    recompense: 380,
    question: "Dessine un requin dans un océan coloré !"
  },
  {
    id: "chien",
    type: "enigme",
    difficulte: "Facile",
    recompense: 100,
    question: "Quel animal aboie ?",
    reponse: ["chien"]
  },
  {
    id: "horloge",
    type: "enigme",
    difficulte: "Moyen",
    recompense: 280,
    question: "J'ai des aiguilles mais je ne pique pas. Qui suis-je ?",
    reponse: ["horloge", "montre"]
  },
  {
    id: "serviette",
    type: "enigme",
    difficulte: "Difficile",
    recompense: 550,
    question: "Plus je sèche, plus je deviens mouillée. Qui suis-je ?",
    reponse: ["serviette"]
  },
  {
    id: "banane",
    type: "enigme",
    difficulte: "Facile",
    recompense: 130,
    question: "Quel fruit est jaune et courbé ?",
    reponse: ["banane"]
  },
  {
    id: "futur",
    type: "enigme",
    difficulte: "Expert",
    recompense: 800,
    question: "Je suis toujours devant toi mais tu ne peux jamais me voir. Qui suis-je ?",
    reponse: ["futur", "l'avenir", "avenir"]
  },
 {
    id: "botte",
    type: "cherche",
    difficulte: "Facile",
    recompense: 70,
    question: "Trouve et colorie la botte !",
    objet: "botte"
  },
 {
    id: "pot-peinture",
    type: "cherche",
    difficulte: "Moyen",
    recompense: 150,
    question: "Trouve et colorie le pot de peinture bleu !",
    objet: "pot de peinture bleu"
  },
  {
    id: "telephone",
    type: "cherche",
    difficulte: "Moyen",
    recompense: 270,
    question: "Trouve et colorie le téléphone !",
    objet: "téléphone"
  },
  {
    id: "ballon-foot",
    type: "cherche",
    difficulte: "Moyen",
    recompense: 400,
    question: "Trouve et colorie le ballon de foot !",
    objet: "ballon de foot"
  },
 {
    id: "cle",
    type: "cherche",
    difficulte: "Difficile",
    recompense: 780,
    question: "Trouve et colorie la clé !",
    objet: "clé"
  },
   {
    id: "brosse-dents",
    type: "cherche",
    difficulte: "Difficile",
    recompense: 790,
    question: "Trouve et colorie la brosse à dents !",
    objet: "brosse à dents"
  },
   {
    id: "billes",
    type: "cherche",
    difficulte: "Difficile",
    recompense: 770,
    question: "Trouve et colorie les billes !",
    objet: "billes"
  },
  {
    id: "coupe",
    type: "cherche",
    difficulte: "Difficile",
    recompense: 700,
    question: "Trouve et colorie la coupe !",
    objet: "coupe"
  },
  {
    id: "poissons-bleus",
    type: "cherche",
    difficulte: "Expert",
    recompense: 1000,
    question: "Trouve et colorie les minuscules poissons bleus !",
    objet: "poissons bleus"
  },
  {
    id: "billes-transparentes",
    type: "cherche",
    difficulte: "Expert",
    recompense: 1250,
    question: "Trouve et colorie les minuscules billes transparentes !",
    objet: "billes transparentes"
  },
];

function obtenirDefiDuJour(date) {
  const dateDepart = "2026-12-31";
  const debut = new Date(dateDepart + "T00:00:00Z");
  const cible = new Date(date + "T00:00:00Z");

  const types = [...new Set(defis.map(d => d.type))];

  function hasard(texte) {
    let h = 2166136261;
    for (let i = 0; i < texte.length; i++) {
      h ^= texte.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function choisirDefi(type, jour) {
    const disponibles = defis.filter(d => d.type === type);
    return disponibles[hasard(jour + type) % disponibles.length];
  }

  // Aujourd'hui : défi Cherche et trouve.
  let typePrecedent = "cherche";

  if (date === dateDepart) {
    return choisirDefi("cherche", date);
  }

  const jours = Math.round(
    (cible.getTime() - debut.getTime()) / 86400000
  );

  // Pour les dates avant le début du nouveau calendrier.
  if (jours < 0) {
    const nombre = Number(date.replaceAll("-", ""));
    return defis[nombre % defis.length];
  }

  // Mélange déterministe des jours suivants.
  let defiChoisi = null;

  for (let i = 1; i <= jours; i++) {
    const jour = new Date(debut.getTime() + i * 86400000)
      .toISOString()
      .slice(0, 10);

    const typesPossibles = types.filter(t => t !== typePrecedent);
    const typeChoisi =
      typesPossibles[hasard(jour) % typesPossibles.length];

    defiChoisi = choisirDefi(typeChoisi, jour);
    typePrecedent = typeChoisi;
  }

  return defiChoisi;
}

function normaliser(texte) {
  return String(texte || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(le|la|les|un|une|des|l)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Demande à l'IA de vérifier une image.
async function verifierImageAvecIA(image, consigne) {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("La clé OpenAI manque dans Render.");
  }

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: "gpt-4.1-mini",
      input: [{
        role: "user",
        content: [
          { type: "input_text", text: consigne },
          { type: "input_image", image_url: image }
        ]
      }]
    })
  });

  if (!response.ok) {
    console.error("Erreur OpenAI :", await response.text());
    throw new Error("Le service de vérification est indisponible.");
  }

  const data = await response.json();

  const texte = (data.output || [])
    .flatMap(item => item.content || [])
    .filter(item => item.type === "output_text")
    .map(item => item.text)
    .join(" ")
    .trim()
    .toUpperCase();

  return texte.startsWith("OUI");
}

// ANALYSE D'UN LOGO
app.post("/api/analyse", async (req, res) => {
  try {
    const { image, logo } = req.body || {};

    if (!logosAutorises.includes(logo)) {
      return res.status(400).json({ error: "Logo non autorisé" });
    }

    if (!imageValide(image)) {
      return res.status(400).json({ error: "Image invalide" });
    }

    const success = await verifierImageAvecIA(
      image,
      `Le joueur devait dessiner le logo de ${logo}. ` +
      "Est-ce que son dessin ressemble suffisamment au logo demandé ? " +
      "Réponds uniquement par OUI ou NON. Sois très indulgent."
    );

    res.json({ success });
  } catch (error) {
    console.error("Erreur analyse :", error);
    res.status(502).json({ error: "Impossible de vérifier le dessin." });
  }
});

// VÉRIFIER UN DÉFI DESSINÉ
app.post("/api/analyse-defi", verifierConnexion, async (req, res) => {
  try {
    const date = dateFrance();
    const defi = obtenirDefiDuJour(date);
    const { image } = req.body || {};

   if (defi.type !== "dessin" && defi.type !== "cherche") {
  return res.status(400).json({
    erreur: "Ce défi ne se vérifie pas avec une image."
  });
}

    if (!imageValide(image)) {
      return res.status(400).json({ erreur: "Image invalide." });
    }

    const joueur = await joueurs.findOne({ pseudo: req.pseudoJoueur });
    const essais = joueur?.defisDuJour?.[date]?.essais || 0;

    if (essais < 1 || essais >= 3) {
      return res.status(409).json({
        erreur: "Tu dois avoir un essai disponible."
      });
    }

    const correct = await verifierImageAvecIA(
      image,
      `Le défi demandé est : "${defi.question}". ` +
      "Regarde le dessin de l'enfant. Est-ce qu'il représente clairement " +
      "ce qui est demandé ? Réponds uniquement par OUI ou NON. " +
      "Sois très indulgent avec les dessins d'enfants."
    );

    if (!correct) {
      return res.json({ success: false });
    }

    const validationId = crypto.randomBytes(24).toString("hex");

    validationsDefis.set(validationId, {
      pseudo: req.pseudoJoueur,
      date,
      defiId: defi.id,
      expiration: Date.now() + 5 * 60 * 1000
    });

    res.json({ success: true, validationId });
  } catch (error) {
    console.error("Erreur vérification défi :", error);
    res.status(502).json({
      erreur: "Impossible de vérifier le dessin pour le moment."
    });
  }
});

// INSCRIPTION
app.post("/api/inscription", async (req, res) => {
  try {
    const { pseudo, motDePasse, avatar, couleur } = req.body;

    if (!pseudo || !motDePasse) {
      return res.status(400).json({ erreur: "Remplis tous les champs." });
    }

    const pseudoPropre = pseudo.trim().toLowerCase();

    if (pseudoPropre.length < 2 || pseudoPropre.length > 20) {
      return res.status(400).json({ erreur: "Le pseudo doit faire entre 2 et 20 caractères." });
    }

    if (motDePasse.length < 6) {
      return res.status(400).json({ erreur: "Le mot de passe doit faire au moins 6 caractères." });
    }

    const avatarFinal = avatarsAutorises.includes(avatar) ? avatar : "🎮";
    const couleurFinale = couleursAutorisees.includes(couleur) ? couleur : "#7C3AED";

    const sel = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(motDePasse, sel, 64).toString("hex");

    await joueurs.insertOne({
      pseudo: pseudoPropre,
      motDePasse: hash,
      sel,
      pieces: 0,
      niveau: 1,
      progression: {},
      avatar: avatarFinal,
      couleur: couleurFinale,
      defisDuJour: {},
      defisTermines: []
    });

    res.json({ success: true, message: "Compte créé !" });

  } catch (erreur) {
    if (erreur.code === 11000) {
      return res.status(409).json({ erreur: "Ce pseudo est déjà utilisé." });
    }

    console.error(erreur);
    res.status(500).json({ erreur: "Erreur pendant l'inscription." });
  }
});


// CONNEXION
app.post("/api/connexion", async (req, res) => {
  try {
    const { pseudo, motDePasse } = req.body;

    if (!pseudo || !motDePasse) {
      return res.status(400).json({ erreur: "Remplis tous les champs." });
    }

    const joueur = await joueurs.findOne({
      pseudo: pseudo.trim().toLowerCase()
    });

    if (!joueur) {
      return res.status(401).json({ erreur: "Pseudo ou mot de passe incorrect." });
    }

    const hash = crypto.scryptSync(motDePasse, joueur.sel, 64).toString("hex");

    const hashBon = Buffer.from(joueur.motDePasse, "hex");
    const hashTest = Buffer.from(hash, "hex");

    if (
      hashBon.length !== hashTest.length ||
      !crypto.timingSafeEqual(hashBon, hashTest)
    ) {
      return res.status(401).json({ erreur: "Pseudo ou mot de passe incorrect." });
    }

    const token = crypto.randomBytes(32).toString("hex");

    sessions.set(token, joueur.pseudo);

    res.json({
      success: true,
      token,
      pseudo: joueur.pseudo,
      pieces: joueur.pieces,
      niveau: joueur.niveau,
      progression: joueur.progression,
      avatar: joueur.avatar,
      couleur: joueur.couleur
    });

  } catch (erreur) {
    console.error(erreur);
    res.status(500).json({ erreur: "Erreur pendant la connexion." });
  }
});


// PROFIL
app.get("/api/profil", verifierConnexion, async (req, res) => {
  try {
    const joueur = await joueurs.findOne(
      { pseudo: req.pseudoJoueur },
      { projection: { motDePasse: 0, sel: 0 } }
    );

    if (!joueur) {
      return res.status(404).json({ erreur: "Joueur introuvable." });
    }

    res.json({
      pseudo: joueur.pseudo,
      pieces: joueur.pieces,
      niveau: joueur.niveau,
      avatar: joueur.avatar,
      couleur: joueur.couleur
    });

  } catch (erreur) {
    console.error(erreur);
    res.status(500).json({ erreur: "Erreur du profil." });
  }
});


app.post("/api/profil", verifierConnexion, async (req, res) => {
  try {
    const { avatar, couleur } = req.body || {};
    const modifications = {};

    if (avatar !== undefined) {
      if (!avatarsAutorises.includes(avatar)) {
        return res.status(400).json({ erreur: "Avatar invalide." });
      }
      modifications.avatar = avatar;
    }

    if (couleur !== undefined) {
      if (!couleursAutorisees.includes(couleur)) {
        return res.status(400).json({ erreur: "Couleur invalide." });
      }
      modifications.couleur = couleur;
    }

    if (Object.keys(modifications).length === 0) {
      return res.status(400).json({ erreur: "Aucune modification." });
    }

    const resultat = await joueurs.updateOne(
      { pseudo: req.pseudoJoueur },
      { $set: modifications }
    );

    if (resultat.matchedCount === 0) {
      return res.status(404).json({ erreur: "Joueur introuvable." });
    }

    res.json({ success: true });

  } catch (erreur) {
    console.error(erreur);
    res.status(500).json({ erreur: "Erreur pendant la modification du profil." });
  }
});

// SAUVEGARDE DES PIÈCES
app.post("/api/sauvegarder", verifierConnexion, async (req, res) => {
  try {
    const { pieces } = req.body;

    if (!Number.isInteger(pieces) || pieces < 0) {
      return res.status(400).json({ erreur: "Nombre de pièces invalide." });
    }

    await joueurs.updateOne(
      { pseudo: req.pseudoJoueur },
      { $set: { pieces } }
    );

    res.json({ success: true });

  } catch (erreur) {
    console.error(erreur);
    res.status(500).json({ erreur: "Erreur pendant la sauvegarde." });
  }
});


// DÉFI DU JOUR
app.get("/api/defi-du-jour", async (req, res) => {
  try {
   const date = dateFrance();
    const defi = obtenirDefiDuJour(date);

    const { reponse, ...defiPublic } = defi;

    let essaisUtilises = 0;
    let dejaTermine = false;

    const token = req.headers.authorization;
    const pseudo = sessions.get(token);

    if (pseudo) {
      const joueur = await joueurs.findOne({ pseudo });

      if (joueur) {
        essaisUtilises = joueur.defisDuJour?.[date]?.essais || 0;
        dejaTermine = joueur.defisTermines?.includes(date) || false;
      }
    }

    res.json({
      date,
      defi: defiPublic,
      essaisUtilises,
      essaisRestants: Math.max(0, 3 - essaisUtilises),
      dejaTermine,
      perdu: essaisUtilises >= 3 && !dejaTermine
    });

  } catch (erreur) {
    console.error(erreur);
    res.status(500).json({ erreur: "Impossible de charger le défi du jour." });
  }
});


// COMPTER UN ESSAI
app.post("/api/defi-du-jour/essai", verifierConnexion, async (req, res) => {
  try {
   const date = dateFrance();
    
    const joueur = await joueurs.findOne({
      pseudo: req.pseudoJoueur
    });

    if (!joueur) {
      return res.status(404).json({ erreur: "Joueur introuvable." });
    }

    const essais = joueur.defisDuJour?.[date]?.essais || 0;

    if (joueur.defisTermines?.includes(date)) {
      return res.status(400).json({ erreur: "Tu as déjà réussi le défi du jour." });
    }

    if (essais >= 3) {
      return res.status(400).json({ erreur: "Tu as utilisé tes 3 essais." });
    }

    await joueurs.updateOne(
      { pseudo: req.pseudoJoueur },
      { $inc: { [`defisDuJour.${date}.essais`]: 1 } }
    );

    res.json({
      success: true,
      essaisRestants: 2 - essais
    });

  } catch (erreur) {
    console.error(erreur);
    res.status(500).json({ erreur: "Impossible d'enregistrer cet essai." });
  }
});


// RÉUSSITE DU DÉFI
app.post("/api/defi-du-jour/reussite", verifierConnexion, async (req, res) => {
  try {
   const date = dateFrance();
    const defi = obtenirDefiDuJour(date);

    const { reponse, validationId } = req.body;

    const joueur = await joueurs.findOne({
      pseudo: req.pseudoJoueur
    });

    if (!joueur) {
      return res.status(404).json({ erreur: "Joueur introuvable." });
    }

    const essais = joueur.defisDuJour?.[date]?.essais || 0;

    if (joueur.defisTermines?.includes(date)) {
      return res.status(400).json({ erreur: "Défi déjà réussi." });
    }

    if (essais < 1 || essais >= 3) {
      return res.status(400).json({ erreur: "Aucun essai valide disponible." });
    }

    let correct = false;

    if (defi.type === "enigme") {
      const reponsesAcceptees = Array.isArray(defi.reponse)
        ? defi.reponse
        : [defi.reponse];

    const reponsePropre = normaliser(reponse || "")
  .replace(/^(le|la|les|un|une|des|l')\s*/i, "")
  .trim();
      
     correct = reponsesAcceptees.some(valeur => {
  const valeurPropre = normaliser(valeur || "")
    .replace(/^(le|la|les|un|une|des|l')\s*/i, "")
    .trim();

  return valeurPropre === reponsePropre;
});

      if (!correct) {
        return res.status(400).json({ erreur: "Mauvaise réponse." });
      }

    } else if (defi.type === "dessin") {
      const validation = validationsDefis.get(validationId);

      if (
        !validation ||
        validation.pseudo !== req.pseudoJoueur ||
        validation.date !== date ||
        validation.defiId !== defi.id ||
        validation.expiration < Date.now()
      ) {
        return res.status(400).json({ erreur: "Le dessin n'a pas été vérifié." });
      }

      validationsDefis.delete(validationId);
      correct = true;

    } else if (defi.type === "cherche") {
      return res.status(400).json({
        erreur: "Le défi de recherche d'image n'est pas encore activé."
      });
    }

    if (!correct) {
      return res.status(400).json({ erreur: "Défi non réussi." });
    }

    const resultat = await joueurs.updateOne(
      {
        pseudo: req.pseudoJoueur,
        defisTermines: { $ne: date },
        [`defisDuJour.${date}.essais`]: { $gte: 1, $lt: 3 }
      },
      {
        $addToSet: { defisTermines: date },
        $inc: { pieces: defi.recompense }
      }
    );

    if (resultat.modifiedCount !== 1) {
      return res.status(400).json({ erreur: "Le défi a déjà été validé." });
    }

    res.json({
      success: true,
      recompense: defi.recompense,
      pieces: (joueur.pieces || 0) + defi.recompense
    });

  } catch (erreur) {
    console.error(erreur);
    res.status(500).json({ erreur: "Erreur pendant la validation du défi." });
  }
});


// DÉCONNEXION
app.post("/api/deconnexion", verifierConnexion, (req, res) => {
  const token = req.headers.authorization;

  sessions.delete(token);

  res.json({ success: true });
});


// DÉMARRAGE DU SERVEUR
async function demarrerServeur() {
  try {
    await client.connect();

   

    await joueurs.createIndex({ pseudo: 1 }, { unique: true });

    app.listen(PORT, () => {
      console.log(`Serveur lancé sur le port ${PORT}`);
    });

  } catch (erreur) {
    console.error("Erreur de démarrage :", erreur);
    process.exit(1);
  }
}

demarrerServeur();
