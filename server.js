const express = require("express");
const { MongoClient } = require("mongodb");
const crypto = require("crypto");
const path = require("path");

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
  "Plato", "Dropbox", "Google Agenda"
];

const avatarsAutorises = [
  "🎮", "🚀", "👦", "👧", "🐼", "🐱", "🐵"
];

const couleursAutorisees = [
  "#7C3AED", "#2196F3", "#E91E63",
  "#4CAF50", "#FF9800"
];

// VÉRIFIER LA CONNEXION
function verifierConnexion(req, res, next) {
  const token = req.headers.authorization;

  if (!token || !sessions.has(token)) {
    return res.status(401).json({
      erreur: "Tu dois être connecté."
    });
  }

  req.pseudoJoueur = sessions.get(token);
  next();
}

// VÉRIFIER UNE IMAGE
function imageValide(image) {
  return (
    typeof image === "string" &&
    image.startsWith("data:image/png;base64,") &&
    image.length <= 4000000
  );
}

// ANALYSER UN LOGO
app.post("/api/analyse", async (req, res) => {
  try {
    const { image, logo } = req.body;

    if (!logosAutorises.includes(logo)) {
      return res.status(400).json({
        error: "Logo non autorisé"
      });
    }

    if (!imageValide(image)) {
      return res.status(400).json({
        error: "Image invalide"
      });
    }

    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({
        error: "La clé OpenAI manque dans Render."
      });
    }

    const response = await fetch(
      "https://api.openai.com/v1/responses",
      {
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
                text: `Le joueur devait dessiner le logo de ${logo}.
Est-ce que son dessin ressemble suffisamment au logo demandé ?
Réponds uniquement par OUI ou NON.
Sois très indulgent : accepte les dessins approximatifs,
les formes simples et les mauvaises proportions.
Si on reconnaît globalement le logo, réponds OUI.
Ne refuse pas un dessin simplement parce qu'il n'est pas parfait.`
              },
              {
                type: "input_image",
                image_url: image
              }
            ]
          }]
        })
      }
    );

    if (!response.ok) {
      console.error("Erreur OpenAI :", await response.text());

      return res.status(502).json({
        error: "Erreur du service IA"
      });
    }

    const data = await response.json();

    const texte = (data.output || [])
      .flatMap(item => item.content || [])
      .filter(item => item.type === "output_text")
      .map(item => item.text)
      .join(" ")
      .trim()
      .toUpperCase();

    res.json({
      success: texte.startsWith("OUI")
    });

  } catch (error) {
    console.error("Erreur analyse :", error);

    res.status(500).json({
      error: "Erreur serveur"
    });
  }
});

// CRÉER UN COMPTE
app.post("/api/inscription", async (req, res) => {
  try {
    const { pseudo, motDePasse } = req.body;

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

    const existe = await joueurs.findOne({
      pseudo: pseudoPropre
    });

    if (existe) {
      return res.status(409).json({
        erreur: "Ce pseudo est déjà utilisé."
      });
    }

    const sel = crypto.randomBytes(16).toString("hex");

    const hash = crypto
      .scryptSync(motDePasse, sel, 64)
      .toString("hex");

    await joueurs.insertOne({
      pseudo: pseudoPropre,
      sel,
      hash,
      pieces: 0,
      niveau: 1,
      progression: {},
      avatar: "🎮",
      couleur: "#7C3AED"
    });

    res.json({
      message: "Compte créé !",
      pseudo: pseudoPropre
    });

  } catch (erreur) {
    console.error("Erreur inscription :", erreur);

    res.status(500).json({
      erreur: "Impossible de créer le compte."
    });
  }
});

// SE CONNECTER
app.post("/api/connexion", async (req, res) => {
  try {
    const { pseudo, motDePasse } = req.body;

    if (
      typeof pseudo !== "string" ||
      typeof motDePasse !== "string" ||
      !pseudo.trim() ||
      !motDePasse
    ) {
      return res.status(400).json({
        erreur: "Remplis le pseudo et le mot de passe."
      });
    }

    const pseudoPropre = pseudo.trim().toLowerCase();

    const joueur = await joueurs.findOne({
      pseudo: pseudoPropre
    });

    if (!joueur) {
      return res.status(401).json({
        erreur: "Pseudo ou mot de passe incorrect."
      });
    }

    const hashTest = crypto.scryptSync(
      motDePasse,
      joueur.sel,
      64
    );

    const hashOriginal = Buffer.from(joueur.hash, "hex");

    if (
      hashTest.length !== hashOriginal.length ||
      !crypto.timingSafeEqual(hashTest, hashOriginal)
    ) {
      return res.status(401).json({
        erreur: "Pseudo ou mot de passe incorrect."
      });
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

    res.status(500).json({
      erreur: "Impossible de se connecter."
    });
  }
});

// RÉCUPÉRER LE PROFIL
app.get("/api/profil", verifierConnexion, async (req, res) => {
  try {
    const joueur = await joueurs.findOne(
      { pseudo: req.pseudoJoueur },
      {
        projection: {
          _id: 0,
          pseudo: 1,
          pieces: 1,
          niveau: 1,
          progression: 1,
          avatar: 1,
          couleur: 1
        }
      }
    );

    if (!joueur) {
      return res.status(404).json({
        erreur: "Profil introuvable."
      });
    }

    res.json({
      ...joueur,
      avatar: joueur.avatar || "🎮",
      couleur: joueur.couleur || "#7C3AED"
    });

  } catch (erreur) {
    console.error("Erreur profil :", erreur);

    res.status(500).json({
      erreur: "Impossible de charger le profil."
    });
  }
});

// MODIFIER L'AVATAR ET LA COULEUR
app.post("/api/profil", verifierConnexion, async (req, res) => {
  try {
    const { avatar, couleur } = req.body;

    if (
      avatar !== undefined &&
      !avatarsAutorises.includes(avatar)
    ) {
      return res.status(400).json({
        erreur: "Avatar non autorisé."
      });
    }

    if (
      couleur !== undefined &&
      !couleursAutorisees.includes(couleur)
    ) {
      return res.status(400).json({
        erreur: "Couleur non autorisée."
      });
    }

    const modifications = {};

    if (avatar !== undefined) {
      modifications.avatar = avatar;
    }

    if (couleur !== undefined) {
      modifications.couleur = couleur;
    }

    if (Object.keys(modifications).length === 0) {
      return res.status(400).json({
        erreur: "Aucune modification reçue."
      });
    }

    await joueurs.updateOne(
      { pseudo: req.pseudoJoueur },
      { $set: modifications }
    );

    res.json({
      message: "Profil mis à jour !",
      avatar: avatar,
      couleur: couleur
    });

  } catch (erreur) {
    console.error("Erreur modification profil :", erreur);

    res.status(500).json({
      erreur: "Impossible de modifier le profil."
    });
  }
});

// SAUVEGARDER LES PIÈCES
app.post("/api/sauvegarder", verifierConnexion, async (req, res) => {
  try {
    const { pieces } = req.body;

    if (!Number.isInteger(pieces) || pieces < 0) {
      return res.status(400).json({
        erreur: "Nombre de pièces invalide."
      });
    }

    await joueurs.updateOne(
      { pseudo: req.pseudoJoueur },
      { $set: { pieces } }
    );

    res.json({
      message: "Pièces sauvegardées !"
    });

  } catch (erreur) {
    console.error("Erreur sauvegarde :", erreur);

    res.status(500).json({
      erreur: "Impossible de sauvegarder."
    });
  }
});

// DÉMARRER LE SERVEUR
async function demarrerServeur() {
  try {
    await client.connect();

    console.log("MongoDB connecté !");

    await joueurs.createIndex(
      { pseudo: 1 },
      { unique: true }
    );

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
