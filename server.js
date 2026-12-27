const express = require("express");
const { MongoClient } = require("mongodb");
const crypto = require("crypto");
const client = new MongoClient(process.env.MONGODB_URI);
const db = client.db("dessine_bon_logos");
const joueurs = db.collection("joueurs");
const sessions = new Map();
async function connecterMongoDB() {
  await client.connect();
  console.log("MongoDB connecté !");

  await joueurs.createIndex(
    { pseudo: 1 },
    { unique: true }
  );

  console.log("Comptes prêts !");
}

connecterMongoDB().catch(console.error);
const path = require("path");
const app = express();

app.use(express.json({ limit: "5mb" }));
app.use(express.static(__dirname));

const logosAutorises = [
  "YouTube", "Samsung", "LEGO", "Burger King", "TikTok",
  "Snapchat", "Spotify", "Xbox", "Pepsi", "Instagram",
  "Copilot", "X", "YouTube Shorts", "KFC", "ChatGPT",
  "Calculatrice", "Disney+", "Starbucks", "Paramètres",
  "Plato", "Dropbox", "Google Agenda"
];

app.post("/api/analyse", async (req, res) => {
  try {
    const { image, logo } = req.body;

    if (!logosAutorises.includes(logo)) {
      return res.status(400).json({ error: "Logo non autorisé" });
    }

    if (
      typeof image !== "string" ||
      !image.startsWith("data:image/png;base64,") ||
      image.length > 4_000_000
    ) {
      return res.status(400).json({ error: "Image invalide" });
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
              text: `Le joueur devait dessiner le logo de ${logo}. 
              Observe l'image. Le dessin ressemble-t-il suffisamment 
              au logo demandé pour être accepté ? Réponds uniquement 
              par OUI ou NON.Sois très indulgent ! Accepte les dessins approximatifs, les formes simples, les mauvaises proportions et les logos dessinés avec peu de détails. Si on reconnaît globalement le logo, réponds OUI.Ne refuse pas un dessin simplement parce qu'il n'est pas parfait.`,
            },
            {
              type: "input_image",
              image_url: image
            }
          ]
        }]
      })
    });

    if (!response.ok) {
      console.error(await response.text());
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
    console.error(error);
    res.status(500).json({ error: "Erreur serveur" });
  }
});
// SAUVEGARDER LES PIECES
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

    res.json({ message: "Pièces sauvegardées !" });

  } catch (erreur) {
    res.status(500).json({
      erreur: "Impossible de sauvegarder."
    });
  }
});
// CREER UN COMPTE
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
app.post("/api/inscription", async (req, res) => {
  try {
    const { pseudo, motDePasse } = req.body;

    if (!pseudo || !motDePasse || motDePasse.length < 6) {
      return res.status(400).json({
        erreur: "Pseudo ou mot de passe invalide (6 caractères minimum)."
      });
    }

    const pseudoPropre = pseudo.trim().toLowerCase();

    const existe = await joueurs.findOne({ pseudo: pseudoPropre });

    if (existe) {
      return res.status(409).json({
        erreur: "Ce pseudo est déjà utilisé."
      });
    }

    const sel = crypto.randomBytes(16).toString("hex");

    const hash = crypto.scryptSync(motDePasse, sel, 64).toString("hex");

    await joueurs.insertOne({
      pseudo: pseudoPropre,
      sel,
      hash,
      pieces: 0,
      niveau: 1,
      progression: {}
    });

    res.json({
      message: "Compte créé !",
      pseudo: pseudoPropre
    });

  } catch (erreur) {
    res.status(500).json({
      erreur: "Impossible de créer le compte."
    });
  }
});
// CONNEXION A UN COMPTE
app.post("/api/connexion", async (req, res) => {
  try {
    const { pseudo, motDePasse } = req.body;

    if (!pseudo || !motDePasse) {
      return res.status(400).json({
        erreur: "Remplis le pseudo et le mot de passe."
      });
    }

    const pseudoPropre = pseudo.trim().toLowerCase();
    const joueur = await joueurs.findOne({ pseudo: pseudoPropre });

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
  pieces: joueur.pieces,
  niveau: joueur.niveau,
  progression: joueur.progression
});

  } catch (erreur) {
    res.status(500).json({
      erreur: "Impossible de se connecter."
    });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log("Serveur lancé sur le port " + port);
});
