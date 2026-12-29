const express = require("express");
const { MongoClient } = require("mongodb");
const crypto = require("crypto");

const app = express();
const port = process.env.PORT || 3000;

if (!process.env.MONGODB_URI) {
  console.error("La variable MONGODB_URI manque dans Render.");
  process.exit(1);
}

const client = new MongoClient(process.env.MONGODB_URI);
const db = client.db("dessine_bon_logos");
const joueurs = db.collection("joueurs");
const sessions = new Map();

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
    image.startsWith("data:image/png;base64,") &&
    image.length <= 4000000;
}

// Date commune à tous les joueurs : fuseau horaire français.
function dateFrance() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

// LISTE DES DÉFIS
const defis = [
  {
    id: "enigme-peche",
    type: "enigme",
    difficulte: "Facile",
    recompense: 150,
    question: "2 fils et 2 pères vont à la pêche. Ils attrapent 3 poissons et chacun en reçoit un. Comment est-ce possible ?",
    reponse: ["3 personnes", "trois personnes", "grand pere pere fils", "un grand pere un pere et un fils"]
  },
  {
    id: "enigme-prenom",
    type: "enigme",
    difficulte: "Facile",
    recompense: 100,
    question: "Je t'appartiens, mais les autres me disent plus souvent que toi. Qui suis-je ?",
    reponse: ["ton prenom", "prenom", "mon prenom"]
  },
  {
    id: "paysage-lac",
    type: "dessin",
    difficulte: "Facile",
    recompense: 180,
    question: "Dessine un paysage avec un lac, un bateau, un soleil couchant, des oiseaux et des nuages."
  },
  {
    id: "paysage-montagne",
    type: "dessin",
    difficulte: "Moyen",
    recompense: 300,
    question: "Dessine une montagne enneigée, une forêt de sapins et une petite rivière."
  },
  {
    id: "paysage-foret",
    type: "dessin",
    difficulte: "Moyen",
    recompense: 350,
    question: "Dessine une forêt mystérieuse avec un grand arbre, des champignons et un rayon de soleil."
  },
  {
    id: "dragon",
    type: "dessin",
    difficulte: "Difficile",
    recompense: 700,
    question: "Dessine un dragon détaillé avec des écailles, des ailes et des ombres."
  },
  {
    id: "chateau",
    type: "dessin",
    difficulte: "Difficile",
    recompense: 800,
    question: "Dessine un château fantastique avec des tours, un pont et un paysage détaillé."
  },
  {
    id: "ville-futuriste",
    type: "dessin",
    difficulte: "Moyen",
    recompense: 400,
    question: "Dessine une ville futuriste avec des immeubles hauts et des véhicules volants."
  },
  {
    id: "manga",
    type: "dessin",
    difficulte: "Difficile",
    recompense: 850,
    question: "Dessine un personnage de manga de la tête jusqu'au bassin, avec des vêtements détaillés et des ombres."
  }
];

function obtenirDefiDuJour(date) {
  const nombre = Number(date.replaceAll("-", ""));
  return defis[nombre % defis.length];
}

function normaliser(texte) {
  return String(texte || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.,!?']/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

// ANALYSE D'UN LOGO
app.post("/api/analyse", async (req, res) => {
  try {
    const { image, logo } = req.body;

    if (!logosAutorises.includes(logo)) {
      return res.status(400).json({ error: "Logo non autorisé" });
    }

    if (!imageValide(image)) {
      return res.status(400).json({ error: "Image invalide" });
    }

    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({ error: "Clé OpenAI manquante." });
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
            {
              type: "input_text",
              text: `Le joueur devait dessiner le logo de ${logo}. Est-ce que son dessin ressemble suffisamment au logo demandé ? Réponds uniquement par OUI ou NON. Sois très indulgent.`
            },
            { type: "input_image", image_url: image }
          ]
        }]
      })
    });

    if (!response.ok) {
      console.error("Erreur OpenAI :", await response.text());
      return res.status(502).json({ error: "Erreur du service IA" });
    }

    const data = await response.json();
    const texte = (data.output || [])
      .flatMap(item => item.content || [])
      .filter(item => item.type === "output_text")
      .map(item => item.text)
      .join(" ")
      .trim()
      .toUpperCase();

    res.json({ success: texte.startsWith("OUI") });
  } catch (error) {
    console.error("Erreur analyse :", error);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// INSCRIPTION
app.post("/api/inscription", async (req, res) => {
  try {
    const { pseudo, motDePasse, avatar, couleur } = req.body;
    if (
      typeof pseudo !== "string" ||
      typeof motDePasse !== "string" ||
      pseudo.trim().length < 2 ||
      pseudo.trim().length > 20 ||
      motDePasse.length < 6
    ) {
      return res.status(400).json({
        erreur: "Pseudo de 2 à 20 caractères et mot de passe de 6 caractères minimum."
      });
    }

    const pseudoPropre = pseudo.trim().toLowerCase();

    if (await joueurs.findOne({ pseudo: pseudoPropre })) {
      return res.status(409).json({ erreur: "Ce pseudo est déjà utilisé." });
    }

    const sel = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(motDePasse, sel, 64).toString("hex");

    await joueurs.insertOne({
      pseudo: pseudoPropre,
      sel,
      hash,
      pieces: 0,
      niveau: 1,
      progression: {},
     avatar: typeof avatar === "string" ? avatar : "🎮",
couleur: typeof couleur === "string" ? couleur : "#7C3AED",
      defisDuJour: {},
      defisTermines: []
    });

    res.json({ message: "Compte créé !", pseudo: pseudoPropre });
  } catch (erreur) {
    console.error("Erreur inscription :", erreur);
    res.status(500).json({ erreur: "Impossible de créer le compte." });
  }
});

// CONNEXION
app.post("/api/connexion", async (req, res) => {
  try {
    const { pseudo, motDePasse } = req.body;

    if (typeof pseudo !== "string" || typeof motDePasse !== "string" ||
        !pseudo.trim() || !motDePasse) {
      return res.status(400).json({ erreur: "Remplis le pseudo et le mot de passe." });
    }

    const joueur = await joueurs.findOne({
      pseudo: pseudo.trim().toLowerCase()
    });

    if (!joueur) {
      return res.status(401).json({ erreur: "Pseudo ou mot de passe incorrect." });
    }

    const hashTest = crypto.scryptSync(motDePasse, joueur.sel, 64);
    const hashOriginal = Buffer.from(joueur.hash, "hex");

    if (hashTest.length !== hashOriginal.length ||
        !crypto.timingSafeEqual(hashTest, hashOriginal)) {
      return res.status(401).json({ erreur: "Pseudo ou mot de passe incorrect." });
    }

    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, joueur.pseudo);

    res.json({
      message: "Connexion réussie !",
      token,
      pseudo: joueur.pseudo,
      pieces: joueur.pieces || 0,
      niveau: joueur.niveau || 1,
      progression: joueur.progression || {},
      avatar: joueur.avatar || "🎮",
      couleur: joueur.couleur || "#7C3AED"
    });
  } catch (erreur) {
    console.error("Erreur connexion :", erreur);
    res.status(500).json({ erreur: "Impossible de se connecter." });
  }
});

// PROFIL
app.get("/api/profil", verifierConnexion, async (req, res) => {
  try {
    const joueur = await joueurs.findOne(
      { pseudo: req.pseudoJoueur },
      { projection: { _id: 0, pseudo: 1, pieces: 1, niveau: 1,
        progression: 1, avatar: 1, couleur: 1 } }
    );

    if (!joueur) return res.status(404).json({ erreur: "Profil introuvable." });

    res.json({
      ...joueur,
      avatar: joueur.avatar || "🎮",
      couleur: joueur.couleur || "#7C3AED"
    });
  } catch (erreur) {
    console.error("Erreur profil :", erreur);
    res.status(500).json({ erreur: "Impossible de charger le profil." });
  }
});

// MODIFIER LE PROFIL
app.post("/api/profil", verifierConnexion, async (req, res) => {
  try {
    const { avatar, couleur } = req.body;

    if (avatar !== undefined && !avatarsAutorises.includes(avatar)) {
      return res.status(400).json({ erreur: "Avatar non autorisé." });
    }

    if (couleur !== undefined && !couleursAutorisees.includes(couleur)) {
      return res.status(400).json({ erreur: "Couleur non autorisée." });
    }

    const modifications = {};
    if (avatar !== undefined) modifications.avatar = avatar;
    if (couleur !== undefined) modifications.couleur = couleur;

    if (!Object.keys(modifications).length) {
      return res.status(400).json({ erreur: "Aucune modification reçue." });
    }

    await joueurs.updateOne(
      { pseudo: req.pseudoJoueur },
      { $set: modifications }
    );

    res.json({ message: "Profil mis à jour !", ...modifications });
  } catch (erreur) {
    console.error("Erreur modification profil :", erreur);
    res.status(500).json({ erreur: "Impossible de modifier le profil." });
  }
});

// SAUVEGARDER LES PIÈCES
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

    res.json({ message: "Pièces sauvegardées !" });
  } catch (erreur) {
    console.error("Erreur sauvegarde :", erreur);
    res.status(500).json({ erreur: "Impossible de sauvegarder." });
  }
});

// CHARGER LE DÉFI DU JOUR
app.get("/api/defi-du-jour", async (req, res) => {
  try {
    const date = dateFrance();
    const defi = obtenirDefiDuJour(date);
    const token = req.headers.authorization;

    let essaisUtilises = 0;
    let dejaTermine = false;

    if (token && sessions.has(token)) {
      const joueur = await joueurs.findOne({ pseudo: sessions.get(token) });
      essaisUtilises = joueur?.defisDuJour?.[date]?.essais || 0;
      dejaTermine = joueur?.defisTermines?.includes(date) || false;
    }

    res.json({
      date,
      defi,
      essaisUtilises,
      essaisRestants: Math.max(0, 3 - essaisUtilises),
      dejaTermine,
      perdu: essaisUtilises >= 3 && !dejaTermine
    });
  } catch (erreur) {
    console.error("Erreur défi du jour :", erreur);
    res.status(500).json({ erreur: "Impossible de charger le défi." });
  }
});

// ENREGISTRER UN ESSAI
app.post("/api/defi-du-jour/essai", verifierConnexion, async (req, res) => {
  try {
    const date = dateFrance();
    const champ = `defisDuJour.${date}.essais`;

    const resultat = await joueurs.updateOne(
      {
        pseudo: req.pseudoJoueur,
        defisTermines: { $ne: date },
        $or: [
          { [champ]: { $exists: false } },
          { [champ]: { $lt: 3 } }
        ]
      },
      { $inc: { [champ]: 1 } }
    );

    const joueur = await joueurs.findOne({ pseudo: req.pseudoJoueur });
    const essaisUtilises = joueur?.defisDuJour?.[date]?.essais || 0;

    if (!resultat.modifiedCount) {
      return res.status(409).json({
        erreur: "Tu as déjà utilisé tes 3 essais.",
        essaisUtilises,
        perdu: essaisUtilises >= 3
      });
    }

    res.json({
      essaisUtilises,
      essaisRestants: Math.max(0, 3 - essaisUtilises),
      perdu: essaisUtilises >= 3
    });
  } catch (erreur) {
    console.error("Erreur essai défi :", erreur);
    res.status(500).json({ erreur: "Impossible d'enregistrer cet essai." });
  }
});

// VALIDER UNE VICTOIRE ET DONNER LA RÉCOMPENSE
app.post("/api/defi-du-jour/reussite", verifierConnexion, async (req, res) => {
  try {
    const date = dateFrance();
    const defi = obtenirDefiDuJour(date);
    const { reponse, validationIA } = req.body || {};

    const joueur = await joueurs.findOne({ pseudo: req.pseudoJoueur });
    const essais = joueur?.defisDuJour?.[date]?.essais || 0;

    if (joueur?.defisTermines?.includes(date)) {
      return res.status(409).json({ erreur: "Tu as déjà gagné aujourd'hui." });
    }

    if (essais < 1 || essais >= 3) {
      return res.status(409).json({ erreur: "Tu n'as plus d'essais disponibles." });
    }

    let correct = false;

    if (defi.type === "enigme") {
      const saisie = normaliser(reponse);
      correct = defi.reponse.some(rep => normaliser(rep) === saisie);
    } else {
      correct = validationIA === true;
    }

    if (!correct) {
      return res.status(400).json({ erreur: "Défi non validé." });
    }

    const resultat = await joueurs.updateOne(
      {
        pseudo: req.pseudoJoueur,
        defisTermines: { $ne: date },
        [`defisDuJour.${date}.essais`]: { $lt: 3 }
      },
      {
        $addToSet: { defisTermines: date },
        $inc: { pieces: defi.recompense }
      }
    );

    if (!resultat.modifiedCount) {
      return res.status(409).json({ erreur: "Défi déjà terminé ou essais épuisés." });
    }

    const joueurApres = await joueurs.findOne({ pseudo: req.pseudoJoueur });

    res.json({
      message: "Bravo ! Défi réussi !",
      recompense: defi.recompense,
      pieces: joueurApres?.pieces || 0
    });
  } catch (erreur) {
    console.error("Erreur réussite défi :", erreur);
    res.status(500).json({ erreur: "Impossible d'enregistrer la victoire." });
  }
});

// DÉMARRER LE SERVEUR
async function demarrerServeur() {
  try {
    await client.connect();
    console.log("MongoDB connecté !");

    await joueurs.createIndex({ pseudo: 1 }, { unique: true });

    console.log("Comptes prêts !");

    app.listen(port, () => {
      console.log("Serveur lancé sur le port " + port);
    });
  } catch (erreur) {
    console.error("Impossible de démarrer le serveur :", erreur);
    process.exit(1);
  }
}

demarrerServeur();
