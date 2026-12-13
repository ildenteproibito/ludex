import type { Lang } from './lang'

export type LegalId = 'privacy' | 'terms' | 'cookies'

export interface LegalSection {
  id: string
  title: string
  body?: string[]
  list?: string[]
}

export interface LegalDoc {
  title: string
  lead: string
  updated: string
  sections: LegalSection[]
}

export const legalIds: LegalId[] = ['privacy', 'terms', 'cookies']

const en: Record<LegalId, LegalDoc> = {
  privacy: {
    title: 'Privacy Policy',
    lead: 'What the Ludex website does with data, in plain language. Short version: nothing leaves your browser.',
    updated: '13 December 2026',
    sections: [
      { id: 'short', title: 'Short version', body: ['Ludex has no accounts, no sign-up and no analytics. Reading this site does not create a profile of you.'] },
      { id: 'collect', title: 'Data we collect', body: ['The site is static. It never asks for a name, an e-mail address, a phone number, a payment detail or any other personal detail, and it has no form that sends data.'] },
      { id: 'device', title: 'Data stored on your device', body: ['The site saves two small values in your browser (localStorage): the language you picked and the hearts of the demo wishlist.'], list: ['They stay on your device and are never sent to a server.', 'They survive a reload, so your choice is kept.', 'They disappear when you clear the browser data.'] },
      { id: 'hosting', title: 'Hosting and technical logs', body: ['The site runs on Cloudflare Pages. Cloudflare may keep standard technical data (IP address, time, browser type) to deliver the pages and block abuse. Ludex does not use this data for marketing and does not combine it with other data.'] },
      { id: 'third', title: 'Third parties', body: ['No advertising, no tracking pixels, no analytics, no social plugins. Links to GitHub and the game stores open other sites, which follow their own privacy rules.'] },
      { id: 'rights', title: 'Your choices', body: ['You can delete the local values at any time from the Cookie page or from the browser settings. For questions, open a public issue in the GitHub repository.'] },
      { id: 'changes', title: 'Changes', body: ['If this policy changes, the date on this page changes too.'] },
    ],
  },
  terms: {
    title: 'Terms of Service',
    lead: 'The rules for using the Ludex website. The code is open source and free.',
    updated: '13 December 2026',
    sections: [
      { id: 'accept', title: 'Acceptance', body: ['By using this site you accept these terms. If you do not accept them, do not use the site.'] },
      { id: 'license', title: 'Licence', body: ['The source code is released under the MIT licence. You can use it, change it and share it, also in a commercial product, if you keep the copyright and licence notices.'] },
      { id: 'use', title: 'Allowed use', list: ['Do not use the site for unlawful purposes.', 'Do not present Ludex as your own product.', 'Do not remove the licence or the credits.', 'Do not attack, overload or try to break the service.'] },
      { id: 'games', title: 'Game names and artwork', body: ['Game titles, covers and screenshots belong to their owners. Ludex is not affiliated with Valve, Epic Games, CD Projekt or Microsoft.'] },
      { id: 'warranty', title: 'No warranty', body: ['The site is provided “as is”. There is no guarantee that it is always online, complete or free of errors.'] },
      { id: 'liability', title: 'Liability', body: ['To the extent the law allows, the maintainer is not liable for damage caused by the use of the site or of the app.'] },
      { id: 'changes', title: 'Changes', body: ['These terms can change. The date on this page shows the last change.'] },
    ],
  },
  cookies: {
    title: 'Cookie Policy',
    lead: 'Which cookies and local values the site uses. Short version: no cookies.',
    updated: '13 December 2026',
    sections: [
      { id: 'what', title: 'What cookies are', body: ['A cookie is a small file a site can save in your browser. Similar values can also be saved with localStorage, which is not a cookie but works in a similar way.'] },
      { id: 'used', title: 'Cookies we use', body: ['None. The site does not set cookies and does not use third-party cookies.'] },
      { id: 'local', title: 'Local values on this device', body: ['The browser may hold these values, which are never sent to a server:'], list: ['ludex_site_lang — the language you picked.', 'ludex-favorites — the hearts of the demo library.'] },
      { id: 'ads', title: 'Analytics and advertising', body: ['No analytics, no advertising, no profiling. No data is sold or shared.'] },
      { id: 'manage', title: 'How to delete them', body: ['Use the button below, or clear the site data from your browser settings. You can also open the same page in a private window: nothing is kept after you close it.'] },
      { id: 'changes', title: 'Changes', body: ['If the site starts to use cookies, this page is updated before the change.'] },
    ],
  },
}

const it: Record<LegalId, LegalDoc> = {
  privacy: {
    title: 'Privacy Policy',
    lead: 'Cosa fa il sito Ludex con i dati, in parole semplici. In breve: niente esce dal tuo browser.',
    updated: '13 dicembre 2026',
    sections: [
      { id: 'short', title: 'In breve', body: ['Ludex non ha account, non ha registrazione e non ha statistiche. Leggere il sito non crea un profilo su di te.'] },
      { id: 'collect', title: 'Dati che raccogliamo', body: ['Il sito è statico. Non chiede mai nome, e-mail, numero di telefono, dati di pagamento o altri dati personali, e non ha moduli che inviano dati.'] },
      { id: 'device', title: 'Dati salvati sul tuo dispositivo', body: ['Il sito salva due piccoli valori nel browser (localStorage): la lingua scelta e i cuori della wishlist demo.'], list: ['Restano sul tuo dispositivo e non vengono mai inviati a un server.', 'Sopravvivono al ricaricamento, così la scelta resta.', 'Spariscono quando cancelli i dati del browser.'] },
      { id: 'hosting', title: 'Hosting e log tecnici', body: ['Il sito gira su Cloudflare Pages. Cloudflare può conservare dati tecnici standard (indirizzo IP, orario, tipo di browser) per consegnare le pagine e bloccare gli abusi. Ludex non usa questi dati per marketing e non li unisce ad altri dati.'] },
      { id: 'third', title: 'Terze parti', body: ['Nessuna pubblicità, nessun pixel di tracciamento, nessuna statistica, nessun plugin social. I link a GitHub e agli store aprono altri siti, che seguono le proprie regole.'] },
      { id: 'rights', title: 'Le tue scelte', body: ['Puoi cancellare i valori locali in qualsiasi momento dalla pagina Cookie o dalle impostazioni del browser. Per domande, apri una issue pubblica nel repository GitHub.'] },
      { id: 'changes', title: 'Modifiche', body: ['Se questa informativa cambia, cambia anche la data su questa pagina.'] },
    ],
  },
  terms: {
    title: 'Termini di servizio',
    lead: 'Le regole per usare il sito Ludex. Il codice è open source e gratuito.',
    updated: '13 dicembre 2026',
    sections: [
      { id: 'accept', title: 'Accettazione', body: ['Usando questo sito accetti questi termini. Se non li accetti, non usare il sito.'] },
      { id: 'license', title: 'Licenza', body: ['Il codice sorgente è pubblicato con licenza MIT. Puoi usarlo, modificarlo e condividerlo, anche in un prodotto commerciale, se mantieni le note di copyright e di licenza.'] },
      { id: 'use', title: 'Uso consentito', list: ['Non usare il sito per scopi illeciti.', 'Non presentare Ludex come un tuo prodotto.', 'Non rimuovere la licenza o i crediti.', 'Non attaccare, sovraccaricare o provare a rompere il servizio.'] },
      { id: 'games', title: 'Nomi e immagini dei giochi', body: ['Titoli, copertine e screenshot dei giochi appartengono ai rispettivi proprietari. Ludex non è affiliato con Valve, Epic Games, CD Projekt o Microsoft.'] },
      { id: 'warranty', title: 'Nessuna garanzia', body: ['Il sito è fornito “così com’è”. Non c’è garanzia che sia sempre online, completo o senza errori.'] },
      { id: 'liability', title: 'Responsabilità', body: ['Nei limiti consentiti dalla legge, il maintainer non è responsabile per danni causati dall’uso del sito o dell’app.'] },
      { id: 'changes', title: 'Modifiche', body: ['Questi termini possono cambiare. La data su questa pagina indica l’ultima modifica.'] },
    ],
  },
  cookies: {
    title: 'Cookie Policy',
    lead: 'Quali cookie e valori locali usa il sito. In breve: nessun cookie.',
    updated: '13 dicembre 2026',
    sections: [
      { id: 'what', title: 'Cosa sono i cookie', body: ['Un cookie è un piccolo file che un sito può salvare nel browser. Valori simili si possono salvare anche con localStorage, che non è un cookie ma funziona in modo simile.'] },
      { id: 'used', title: 'Cookie che usiamo', body: ['Nessuno. Il sito non imposta cookie e non usa cookie di terze parti.'] },
      { id: 'local', title: 'Valori locali su questo dispositivo', body: ['Il browser può contenere questi valori, che non vengono mai inviati a un server:'], list: ['ludex_site_lang — la lingua che hai scelto.', 'ludex-favorites — i cuori della libreria demo.'] },
      { id: 'ads', title: 'Statistiche e pubblicità', body: ['Nessuna statistica, nessuna pubblicità, nessun profilo. Nessun dato viene venduto o condiviso.'] },
      { id: 'manage', title: 'Come cancellarli', body: ['Usa il pulsante qui sotto, oppure cancella i dati del sito dalle impostazioni del browser. Puoi anche aprire la pagina in una finestra privata: alla chiusura non resta nulla.'] },
      { id: 'changes', title: 'Modifiche', body: ['Se il sito inizierà a usare cookie, questa pagina sarà aggiornata prima del cambiamento.'] },
    ],
  },
}

const es: Record<LegalId, LegalDoc> = {
  privacy: {
    title: 'Política de privacidad',
    lead: 'Qué hace el sitio de Ludex con los datos, en palabras simples. En resumen: nada sale de tu navegador.',
    updated: '13 de diciembre de 2026',
    sections: [
      { id: 'short', title: 'En resumen', body: ['Ludex no tiene cuentas, no tiene registro y no tiene estadísticas. Leer el sitio no crea un perfil sobre ti.'] },
      { id: 'collect', title: 'Datos que recogemos', body: ['El sitio es estático. Nunca pide nombre, correo, teléfono, datos de pago ni otros datos personales, y no tiene formularios que envíen datos.'] },
      { id: 'device', title: 'Datos guardados en tu dispositivo', body: ['El sitio guarda dos valores pequeños en el navegador (localStorage): el idioma que elegiste y los corazones de la lista de deseos de la demo.'], list: ['Se quedan en tu dispositivo y nunca se envían a un servidor.', 'Sobreviven a la recarga, así se mantiene tu elección.', 'Desaparecen cuando borras los datos del navegador.'] },
      { id: 'hosting', title: 'Alojamiento y registros técnicos', body: ['El sitio funciona en Cloudflare Pages. Cloudflare puede guardar datos técnicos estándar (dirección IP, hora, tipo de navegador) para entregar las páginas y bloquear abusos. Ludex no usa estos datos para marketing ni los une a otros datos.'] },
      { id: 'third', title: 'Terceros', body: ['Sin publicidad, sin píxeles de seguimiento, sin estadísticas, sin plugins sociales. Los enlaces a GitHub y a las tiendas abren otros sitios, con sus propias reglas.'] },
      { id: 'rights', title: 'Tus opciones', body: ['Puedes borrar los valores locales en cualquier momento desde la página de cookies o desde los ajustes del navegador. Para preguntas, abre un issue público en el repositorio de GitHub.'] },
      { id: 'changes', title: 'Cambios', body: ['Si esta política cambia, cambia también la fecha de esta página.'] },
    ],
  },
  terms: {
    title: 'Términos del servicio',
    lead: 'Las reglas para usar el sitio de Ludex. El código es de código abierto y gratis.',
    updated: '13 de diciembre de 2026',
    sections: [
      { id: 'accept', title: 'Aceptación', body: ['Al usar este sitio aceptas estos términos. Si no los aceptas, no uses el sitio.'] },
      { id: 'license', title: 'Licencia', body: ['El código fuente se publica con licencia MIT. Puedes usarlo, cambiarlo y compartirlo, también en un producto comercial, si mantienes los avisos de copyright y de licencia.'] },
      { id: 'use', title: 'Uso permitido', list: ['No uses el sitio para fines ilegales.', 'No presentes Ludex como tu producto.', 'No quites la licencia ni los créditos.', 'No ataques, sobrecargues ni intentes romper el servicio.'] },
      { id: 'games', title: 'Nombres e imágenes de los juegos', body: ['Los títulos, las carátulas y las capturas pertenecen a sus dueños. Ludex no está afiliado con Valve, Epic Games, CD Projekt ni Microsoft.'] },
      { id: 'warranty', title: 'Sin garantía', body: ['El sitio se ofrece “tal cual”. No hay garantía de que esté siempre en línea, completo o sin errores.'] },
      { id: 'liability', title: 'Responsabilidad', body: ['En la medida que permite la ley, el maintainer no es responsable de daños causados por el uso del sitio o de la app.'] },
      { id: 'changes', title: 'Cambios', body: ['Estos términos pueden cambiar. La fecha de esta página indica el último cambio.'] },
    ],
  },
  cookies: {
    title: 'Política de cookies',
    lead: 'Qué cookies y valores locales usa el sitio. En resumen: ninguna cookie.',
    updated: '13 de diciembre de 2026',
    sections: [
      { id: 'what', title: 'Qué son las cookies', body: ['Una cookie es un archivo pequeño que un sitio puede guardar en tu navegador. Valores parecidos se pueden guardar con localStorage, que no es una cookie pero funciona de forma similar.'] },
      { id: 'used', title: 'Cookies que usamos', body: ['Ninguna. El sitio no pone cookies y no usa cookies de terceros.'] },
      { id: 'local', title: 'Valores locales en este dispositivo', body: ['El navegador puede tener estos valores, que nunca se envían a un servidor:'], list: ['ludex_site_lang — el idioma que elegiste.', 'ludex-favorites — los corazones de la biblioteca de la demo.'] },
      { id: 'ads', title: 'Estadísticas y publicidad', body: ['Sin estadísticas, sin publicidad, sin perfiles. Ningún dato se vende ni se comparte.'] },
      { id: 'manage', title: 'Cómo borrarlos', body: ['Usa el botón de abajo, o borra los datos del sitio desde los ajustes del navegador. También puedes abrir la página en una ventana privada: al cerrarla no queda nada.'] },
      { id: 'changes', title: 'Cambios', body: ['Si el sitio empieza a usar cookies, esta página se actualiza antes del cambio.'] },
    ],
  },
}

const fr: Record<LegalId, LegalDoc> = {
  privacy: {
    title: 'Politique de confidentialité',
    lead: 'Ce que le site Ludex fait des données, en mots simples. En bref : rien ne quitte votre navigateur.',
    updated: '13 décembre 2026',
    sections: [
      { id: 'short', title: 'En bref', body: ['Ludex n’a pas de comptes, pas d’inscription et pas de statistiques. Lire le site ne crée pas de profil sur vous.'] },
      { id: 'collect', title: 'Données collectées', body: ['Le site est statique. Il ne demande jamais de nom, d’adresse e-mail, de numéro de téléphone, de données de paiement ou d’autres données personnelles, et il n’a pas de formulaire qui envoie des données.'] },
      { id: 'device', title: 'Données sur votre appareil', body: ['Le site garde deux petites valeurs dans le navigateur (localStorage) : la langue choisie et les cœurs de la liste d’envies de la démo.'], list: ['Elles restent sur votre appareil et ne sont jamais envoyées à un serveur.', 'Elles survivent au rechargement, votre choix est donc gardé.', 'Elles disparaissent quand vous effacez les données du navigateur.'] },
      { id: 'hosting', title: 'Hébergement et journaux techniques', body: ['Le site tourne sur Cloudflare Pages. Cloudflare peut garder des données techniques standard (adresse IP, heure, type de navigateur) pour livrer les pages et bloquer les abus. Ludex n’utilise pas ces données pour le marketing et ne les croise pas avec d’autres données.'] },
      { id: 'third', title: 'Tiers', body: ['Aucune publicité, aucun pixel de suivi, aucune statistique, aucun plugin social. Les liens vers GitHub et les boutiques ouvrent d’autres sites, avec leurs propres règles.'] },
      { id: 'rights', title: 'Vos choix', body: ['Vous pouvez effacer les valeurs locales à tout moment depuis la page Cookie ou depuis les réglages du navigateur. Pour une question, ouvrez une issue publique dans le dépôt GitHub.'] },
      { id: 'changes', title: 'Modifications', body: ['Si cette politique change, la date de cette page change aussi.'] },
    ],
  },
  terms: {
    title: 'Conditions d’utilisation',
    lead: 'Les règles pour utiliser le site Ludex. Le code est open source et gratuit.',
    updated: '13 décembre 2026',
    sections: [
      { id: 'accept', title: 'Acceptation', body: ['En utilisant ce site, vous acceptez ces conditions. Si vous ne les acceptez pas, n’utilisez pas le site.'] },
      { id: 'license', title: 'Licence', body: ['Le code source est publié sous licence MIT. Vous pouvez l’utiliser, le modifier et le partager, même dans un produit commercial, si vous gardez les mentions de copyright et de licence.'] },
      { id: 'use', title: 'Usage autorisé', list: ['N’utilisez pas le site à des fins illégales.', 'Ne présentez pas Ludex comme votre produit.', 'Ne retirez pas la licence ni les crédits.', 'N’attaquez pas, ne surchargez pas et n’essayez pas de casser le service.'] },
      { id: 'games', title: 'Noms et visuels des jeux', body: ['Les titres, les jaquettes et les captures appartiennent à leurs propriétaires. Ludex n’est pas affilié à Valve, Epic Games, CD Projekt ou Microsoft.'] },
      { id: 'warranty', title: 'Aucune garantie', body: ['Le site est fourni « tel quel ». Aucune garantie qu’il soit toujours en ligne, complet ou sans erreur.'] },
      { id: 'liability', title: 'Responsabilité', body: ['Dans la mesure permise par la loi, le maintainer n’est pas responsable des dommages causés par l’usage du site ou de l’app.'] },
      { id: 'changes', title: 'Modifications', body: ['Ces conditions peuvent changer. La date de cette page indique la dernière modification.'] },
    ],
  },
  cookies: {
    title: 'Politique de cookies',
    lead: 'Quels cookies et valeurs locales le site utilise. En bref : aucun cookie.',
    updated: '13 décembre 2026',
    sections: [
      { id: 'what', title: 'Ce qu’est un cookie', body: ['Un cookie est un petit fichier qu’un site peut enregistrer dans votre navigateur. Des valeurs similaires peuvent être gardées avec localStorage, qui n’est pas un cookie mais fonctionne de la même façon.'] },
      { id: 'used', title: 'Cookies utilisés', body: ['Aucun. Le site ne pose pas de cookie et n’utilise pas de cookies tiers.'] },
      { id: 'local', title: 'Valeurs locales sur cet appareil', body: ['Le navigateur peut contenir ces valeurs, jamais envoyées à un serveur :'], list: ['ludex_site_lang — la langue choisie.', 'ludex-favorites — les cœurs de la bibliothèque de la démo.'] },
      { id: 'ads', title: 'Statistiques et publicité', body: ['Aucune statistique, aucune publicité, aucun profilage. Aucune donnée n’est vendue ni partagée.'] },
      { id: 'manage', title: 'Comment les effacer', body: ['Utilisez le bouton ci-dessous, ou effacez les données du site dans les réglages du navigateur. Vous pouvez aussi ouvrir la page en fenêtre privée : rien ne reste à la fermeture.'] },
      { id: 'changes', title: 'Modifications', body: ['Si le site commence à utiliser des cookies, cette page sera mise à jour avant le changement.'] },
    ],
  },
}

const docs: Record<Lang, Record<LegalId, LegalDoc>> = { en, it, es, fr }

export function getLegalDoc(lang: Lang, id: LegalId): LegalDoc {
  return docs[lang][id] ?? docs.en[id]
}
