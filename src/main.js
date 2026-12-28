import './style.css';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = "https://lrkiivqbnkkduxfcrbjn.supabase.co"; 
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imxya2lpdnFibmtrZHV4ZmNyYmpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ1MTI0MTMsImV4cCI6MjExMDA4ODQxM30.jpDPREZttmd__dVy2Uy3DdmjRUPQtdd_nUoJWAyOO6Y"; 

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

// ==========================================
// --- VARIABLES GLOBALES ---
// ==========================================
let editingFicheId = null; 
let currentEditingImage = ""; 
let currentTicketType = "";
let currentRelationFicheId = null;
let currentChatTicketId = null;
let currentChatIsAdmin = false;
let currentChatUserName = "";
let isSubmittingEvent = false;
let myCalendar = null;

// Variables pour l'arbre généalogique
let nodesArbreData = {};
let liensArbreData = [];
let panzoomArbre = null;
let currentArbreId = null;
let currentPersoPrincipalId = null;
let allFichesValidees = [];
let outilActuel = 'deplacer';
let premierPersoLien = null;
let playerArbreNetwork = null; // Instance Vis.js côté joueur

// ==========================================
// --- GESTION DES ÉCRANS & AUTH ---
// ==========================================
const screenIntro = document.getElementById('screen-intro');
const screenCredits = document.getElementById('screen-credits');
const screenAuth = document.getElementById('screen-auth');
const screenApp = document.getElementById('screen-app');
const screenAdmin = document.getElementById('screen-admin');
const screenDev = document.getElementById('screen-dev'); 

const btnStart = document.getElementById('btn-start');
const btnContinueCredits = document.getElementById('btn-continue-credits');
const btnDiscordLogin = document.getElementById('btn-discord-login');

function switchScreen(current, next) {
  if(!current || !next) return;
  current.classList.remove('active');
  setTimeout(() => next.classList.add('active'), 800); 
}

if(btnStart) {
  btnStart.addEventListener('click', () => {
    screenIntro.classList.remove('active');
    setTimeout(() => screenCredits.classList.add('active'), 800);
  });
}
if(btnContinueCredits) btnContinueCredits.addEventListener('click', () => switchScreen(screenCredits, screenAuth));

if(btnDiscordLogin) {
  btnDiscordLogin.addEventListener('click', async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'discord',
      options: { redirectTo: 'https://lgdc-rp.vercel.app' }
    });
    if (error) alert("Erreur de connexion.");
  });
}

// ==========================================
// --- CHARGEMENT DES RÔLES ---
// ==========================================
async function loadUserRoles() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { roleApp: 'JOUEUR', roleRp: 'Aucun' };
  
  let { data: profile } = await supabase.from('profiles').select('role_app, role_rp').eq('id', user.id).maybeSingle();
  return {
    roleApp: profile?.role_app || 'JOUEUR',
    roleRp: profile?.role_rp || 'Aucun'
  };
}

async function showApp() {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  screenApp.classList.add('active');
  
  document.querySelectorAll('#screen-app .app-content .view').forEach(v => v.classList.remove('active'));
  document.getElementById('view-accueil').classList.add('active');
  document.querySelectorAll('#screen-app .bottom-nav:not(.admin-nav) .nav-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('#screen-app .bottom-nav:not(.admin-nav) .nav-btn[data-target="accueil"]')?.classList.add('active');

  const { roleApp, roleRp } = await loadUserRoles();
  window.updatePlusMenu(roleApp, roleRp);

  loadActualites();
  loadChroniques();
  loadTempsRP();
}

function showIntro() {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  screenIntro.classList.add('active');
}

async function checkUser() {
  const { data } = await supabase.auth.getSession();
  if (data && data.session) {
    await showApp();
    
    if (window.OneSignal && typeof window.OneSignal.login === 'function') {
      try { window.OneSignal.login(data.session.user.id); } catch(e) { console.warn(e); }
    }
    
  } else {
    showIntro();
  }
}
checkUser(); 

supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_IN') {
    showApp();
  } else if (event === 'SIGNED_OUT') {
    showIntro();
  }
});

// ==========================================
// --- NAVIGATION JOUEUR ---
// ==========================================
const navBtns = document.querySelectorAll('#screen-app .bottom-nav:not(.admin-nav) .nav-btn');
const views = document.querySelectorAll('#screen-app .view');

navBtns.forEach(btn => {
  btn.addEventListener('click', (e) => {
    navBtns.forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    views.forEach(v => v.classList.remove('active'));
    
    const target = e.currentTarget.getAttribute('data-target');
    
    if(target === 'accueil') {
      document.getElementById('view-accueil').classList.add('active');
      loadActualites();
    }
    if(target === 'fiches') {
      document.getElementById('view-fiches').classList.add('active');
    }
    if(target === 'monde') {
      document.getElementById('view-monde').classList.add('active');
    }
    if(target === 'chroniques') {
      document.getElementById('view-chroniques').classList.add('active');
      loadChroniques();
    }
    if(target === 'plus') {
      document.getElementById('view-plus').classList.add('active');
    }
    if(target === 'profil') {
      document.getElementById('view-profil').classList.add('active');
      loadProfil(); 
    }
  });
});

// ==========================================
// --- LOGIQUE DES ONGLETS INTERNES ---
// ==========================================
document.querySelectorAll('[data-panel-target]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    const parentScreen = e.currentTarget.closest('.screen');
    if (!parentScreen) return;

    parentScreen.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');

    parentScreen.querySelectorAll('.panel-content').forEach(c => c.classList.remove('active'));

    const target = e.currentTarget.getAttribute('data-panel-target');
    const targetEl = parentScreen.querySelector(`#panel-${target}`);
    if (targetEl) targetEl.classList.add('active');

    if (target === 'calendrier') loadPlayerEvents();
    if (target === 'arbre') loadArbreJoueur(); // 🔥 NOUVEAU
  });
});

// ==========================================
// --- OUVERTURE ET FERMETURE DES PANELS ---
// ==========================================
window.openPanelScreen = function(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const screen = document.getElementById(screenId);
  if (!screen) return;
  screen.classList.add('active');

  if (screenId === 'screen-panel-plus') {
    screen.querySelectorAll('.panel-content').forEach(c => c.classList.remove('active'));
    const first = screen.querySelector('#panel-calendrier');
    if (first) first.classList.add('active');
    screen.querySelectorAll('[data-panel-target]').forEach(b => b.classList.remove('active'));
    screen.querySelector('[data-panel-target="calendrier"]')?.classList.add('active');
    loadPlayerEvents();
  }

  if (screenId === 'screen-panel-clan') {
    screen.querySelectorAll('.panel-content').forEach(c => c.classList.remove('active'));
    screen.querySelector('#panel-annonces')?.classList.add('active');
    screen.querySelectorAll('[data-panel-target]').forEach(b => b.classList.remove('active'));
    screen.querySelector('[data-panel-target="annonces"]')?.classList.add('active');
  }

  if (screenId === 'screen-panel-chef') {
    screen.querySelectorAll('.panel-content').forEach(c => c.classList.remove('active'));
    screen.querySelector('#panel-gestion-membres')?.classList.add('active');
    screen.querySelectorAll('[data-panel-target]').forEach(b => b.classList.remove('active'));
    screen.querySelector('[data-panel-target="gestion-membres"]')?.classList.add('active');
  }

  if (screenId === 'screen-admin') {
    screen.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    screen.querySelector('#admin-view-accueil')?.classList.add('active');
    screen.querySelectorAll('[data-admin-target]').forEach(b => b.classList.remove('active'));
    screen.querySelector('[data-admin-target="accueil"]')?.classList.add('active');

    loadAdminFiches();
    loadAdminMembres();
    loadAdminTickets();
    loadAdminEvents();
  }

  if (screenId === 'screen-dev') {
    screen.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    screen.querySelector('#dev-view-accueil')?.classList.add('active');
    screen.querySelectorAll('[data-dev-target]').forEach(b => b.classList.remove('active'));
    screen.querySelector('[data-dev-target="accueil"]')?.classList.add('active');

    loadAdminCodes();
    loadDevStats();
    loadDevMembres();
  }
};

// ==========================================
// --- ONGLETS MONDE & FICHES ---
// ==========================================
document.querySelectorAll('.monde-tab-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.monde-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.monde-content').forEach(c => c.classList.remove('active'));
    e.currentTarget.classList.add('active');
    document.getElementById(`monde-${e.currentTarget.getAttribute('data-monde')}`).classList.add('active');
  });
});

document.querySelectorAll('.lore-tab-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.lore-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.lore-content').forEach(c => c.classList.remove('active'));
    e.currentTarget.classList.add('active');
    document.getElementById(`lore-${e.currentTarget.getAttribute('data-lore')}`).classList.add('active');
  });
});

document.querySelectorAll('.sub-tab-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.sub-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.subview').forEach(v => v.classList.remove('active'));
    e.currentTarget.classList.add('active');
    
    const target = e.currentTarget.getAttribute('data-sub');
    document.getElementById(`subview-${target}`).classList.add('active');
    
    if (target === 'mine') loadMyFiches();
    if (target === 'all') loadAllFiches();
    if (target === 'relations') loadMyRelations();
  });
});

// ==========================================
// --- WIZARD FICHES OC ---
// ==========================================
let currentStep = 1;
const totalSteps = 10; 
const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const progressFill = document.getElementById('progress-bar-fill');
const stepNumText = document.getElementById('current-step-num');

window.toggleClanChoice = function() {
  const selectedFaction = document.querySelector('input[name="faction-type"]:checked');
  if(!selectedFaction) return;
  const clanContainer = document.getElementById('clan-choice-container');
  
  if (selectedFaction.value === 'clan') {
    clanContainer.style.display = 'block';
  } else {
    clanContainer.style.display = 'none';
  }
};

function updateWizard() {
  document.querySelectorAll('.wizard-step').forEach(s => s.classList.remove('active'));
  document.getElementById(`step-${currentStep}`).classList.add('active');
  if(stepNumText) stepNumText.textContent = currentStep;
  if(progressFill) progressFill.style.width = `${(currentStep / totalSteps) * 100}%`;
  if(btnPrev) btnPrev.style.visibility = currentStep === 1 ? 'hidden' : 'visible';
  
  if (currentStep === totalSteps && btnNext) {
    btnNext.textContent = editingFicheId ? 'Mettre à jour' : 'Soumettre';
    btnNext.style.background = '#10b981';
  } else if (btnNext) {
    btnNext.textContent = 'Suivant';
    btnNext.style.background = '';
  }
}

if(btnPrev) btnPrev.addEventListener('click', () => { if (currentStep > 1) { currentStep--; updateWizard(); } });

if(btnNext) btnNext.addEventListener('click', async () => {
  if (currentStep === 2) { 
    const nom = document.querySelector('#step-2 input').value;
    if (!nom || nom.trim() === "") { alert("⚠️ Tu dois donner un nom à ton personnage avant de continuer !"); return; }
  }
  
  if (currentStep === 3) { 
    const pelage = document.querySelectorAll('#step-3 input')[0].value;
    const yeux = document.querySelectorAll('#step-3 input')[1].value;
    if (!pelage || !yeux) { alert("⚠️ Remplis au moins la couleur du pelage et des yeux !"); return; }
  }

  if (currentStep === 5) { 
    const origines = document.querySelectorAll('#step-5 textarea')[0].value;
    if (!origines || origines.trim() === "") { alert("⚠️ N'oublie pas d'écrire les origines de ton personnage !"); return; }
  }

  if (currentStep === totalSteps) {
    const sliders2 = document.querySelectorAll('.stat-slider');
    let total = 0; sliders2.forEach(s => total += parseInt(s.value));
    if (total > maxPoints) {
      alert(`⚠️ Tu as dépassé le total de ${maxPoints} points de statistiques (actuel : ${total}). Ajuste tes curseurs.`);
      return;
    }
  }

  if (currentStep < totalSteps) {
    currentStep++;
    updateWizard();
  } else {
    const factionType = document.querySelector('input[name="faction-type"]:checked').value;
    let clan = "";
    if (factionType === 'clan') clan = document.getElementById('oc-clan-select').value;
    else if (factionType === 'solitaire') clan = "Solitaire";
    else clan = "Domestique";

    const nom = document.querySelector('#step-2 input').value; 
    const rang = document.querySelector('#step-2 select').value; 
    const pelage = document.querySelectorAll('#step-3 input')[0].value;
    const yeux = document.querySelectorAll('#step-3 input')[1].value;
    const traits = document.querySelectorAll('#step-4 input')[0].value;
    const qualites = document.querySelectorAll('#step-4 input')[1].value;
    const defauts = document.querySelectorAll('#step-4 input')[2].value;
    const origines = document.querySelectorAll('#step-5 textarea')[0].value;
    const evenements = document.querySelectorAll('#step-5 textarea')[1].value;
    
    const checkedBoxes = document.querySelectorAll('.comp-checkbox:checked');
    const competences_list = Array.from(checkedBoxes).map(cb => cb.value).join(', ');
    const competences_details = document.querySelector('#step-6 textarea').value;
    
    const obj_court = document.querySelectorAll('#step-7 input')[0].value;
    const obj_long = document.querySelectorAll('#step-7 input')[1].value;
    const reves = document.querySelector('#step-7 textarea').value;
    const peurs = document.querySelector('#step-8 input').value;
    const vulnerabilites = document.querySelector('#step-8 textarea').value;

    const stats_force = document.getElementById('stat-force').value;
    const stats_agilite = document.getElementById('stat-agilite').value;
    const stats_endurance = document.getElementById('stat-endurance').value;
    const stats_ruse = document.getElementById('stat-ruse').value;
    const stats_charisme = document.getElementById('stat-charisme').value;

    let imageUrl = currentEditingImage; 
    const fileInput = document.getElementById('image-upload');
    
    if (fileInput.files.length > 0) {
      let uploadedUrls = [];
      const files = Array.from(fileInput.files).slice(0, 3);

      for (const file of files) {
        const fileName = `${Date.now()}_${file.name.replace(/\s/g, '_')}`;
        const { error: uploadError } = await supabase.storage.from('fiches-images').upload(fileName, file);
        if (uploadError) { alert("Erreur upload : " + uploadError.message); return; }
        
        const { data: urlData } = supabase.storage.from('fiches-images').getPublicUrl(fileName);
        uploadedUrls.push(urlData.publicUrl);
      }
      imageUrl = uploadedUrls.join(',');
    }

    const { data: { user } } = await supabase.auth.getUser();

    const ficheData = {
      nom, clan, rang, pelage, yeux, traits, qualites, defauts, origines, evenements, 
      competences_list, competences_details, 
      objectifs_court: obj_court, objectifs_long: obj_long, reves, peurs, vulnerabilites,
      image_url: imageUrl,
      stats_force: parseInt(stats_force), stats_agilite: parseInt(stats_agilite), 
      stats_endurance: parseInt(stats_endurance), stats_ruse: parseInt(stats_ruse), stats_charisme: parseInt(stats_charisme),
      statut: 'En attente' 
    };

    let error;
    if (editingFicheId) {
      const { error: updateError } = await supabase.from('fiches_oc').update(ficheData).eq('id', editingFicheId);
      error = updateError;
    } else {
      const { error: insertError } = await supabase.from('fiches_oc').insert({ ...ficheData, user_id: user.id });
      error = insertError;
    }

    if (error) {
      alert("Erreur : " + error.message);
    } else {
      const toast = document.getElementById('toast-success');
      if(toast) {
        toast.classList.remove('hidden');
        setTimeout(() => toast.classList.add('show'), 50);
        setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.classList.add('hidden'), 500); }, 5000);
      }

      document.querySelectorAll('.wizard-form input, .wizard-form textarea').forEach(el => el.value = '');
      document.querySelectorAll('.wizard-form select').forEach(el => el.selectedIndex = 0);
      document.querySelectorAll('.comp-checkbox').forEach(cb => cb.checked = false);
      
      const previewContainer = document.getElementById('image-preview-container');
      if(previewContainer) previewContainer.innerHTML = '';
      
      document.querySelector('input[name="faction-type"][value="clan"]').checked = true;
      toggleClanChoice();

      editingFicheId = null; 
      currentEditingImage = "";
      currentStep = 1;
      updateWizard();
      
      document.querySelector('[data-sub="mine"]')?.click();
    }
  }
});

const sliders = document.querySelectorAll('.stat-slider');
const pointsLeftDisplay = document.getElementById('points-left');
const maxPoints = 20;

function updateStats() {
  let totalUsed = 0;
  sliders.forEach(s => {
    totalUsed += parseInt(s.value);
    const el = document.getElementById(`val-${s.id.split('-')[1]}`);
    if(el) el.textContent = s.value;
  });
  if(pointsLeftDisplay) {
    pointsLeftDisplay.textContent = maxPoints - totalUsed;
    pointsLeftDisplay.style.color = (maxPoints - totalUsed) < 0 ? '#ef4444' : 'var(--accent)';
  }
}

sliders.forEach(s => {
  s.addEventListener('input', () => {
    let total = 0; sliders.forEach(sl => total += parseInt(sl.value));
    if (total > maxPoints) s.value = parseInt(s.value) - 1;
    updateStats();
  });
});
updateStats();

const fileInput = document.getElementById('image-upload');
if(fileInput) {
  fileInput.addEventListener('change', function(e) {
    const files = e.target.files;
    const previewContainer = document.getElementById('image-preview-container');
    if(previewContainer) previewContainer.innerHTML = ''; 

    if (files.length > 3) {
      alert("⚠️ Tu ne peux sélectionner que 3 images maximum !");
      fileInput.value = ''; 
      return;
    }

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const reader = new FileReader();
      reader.onload = function(event) {
        if(previewContainer) {
          const img = document.createElement('img');
          img.src = event.target.result;
          previewContainer.appendChild(img);
        }
      }
      reader.readAsDataURL(file);
    }
  });
}

// ==========================================
// --- FICHES : MES FICHES, VOIR, DETAILS ---
// ==========================================
async function loadMyFiches() {
  const container = document.getElementById('my-fiches-container');
  if(!container) return;
  container.innerHTML = '<p style="text-align: center; color: gray;">Chargement...</p>';
  const { data: { user } } = await supabase.auth.getUser();
  const { data: fiches, error } = await supabase.from('fiches_oc').select('*').eq('user_id', user.id).order('date_creation', { ascending: false });

  if (error || !fiches || fiches.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: gray;">Tu n\'as pas encore de fiche.</p>';
    return;
  }
  container.innerHTML = '';
  fiches.forEach(fiche => {
    let statusClass = fiche.statut === 'Validée' ? 'status-valide' : (fiche.statut === 'Refusée' ? 'status-refuse' : 'status-attente');
    const card = document.createElement('div');
    card.className = 'fiche-card';
    card.innerHTML = `
      <div class="fiche-card-header"><h4>${fiche.nom}</h4><span class="status-badge ${statusClass}">${fiche.statut}</span></div>
      <div class="fiche-card-info"><p><strong>Clan :</strong> ${fiche.clan}</p><p><strong>Rang :</strong> ${fiche.rang}</p></div>
      <div class="fiche-card-actions">
        <button class="btn-action btn-modifier" onclick="editFiche('${fiche.id}')">Modifier</button>
        <button class="btn-action btn-supprimer" onclick="deleteFiche('${fiche.id}')">Supprimer</button>
      </div>
    `;
    container.appendChild(card);
  });
}

window.editFiche = async function(id) {
  const confirmModif = confirm("⚠️ Si tu modifies ta fiche, elle repassera en 'En attente'. Continuer ?");
  if (!confirmModif) return;
  const { data: fiche, error } = await supabase.from('fiches_oc').select('*').eq('id', id).single();
  if (error || !fiche) return alert("Erreur.");
  editingFicheId = id;
  currentEditingImage = fiche.image_url || "";
  
  if (fiche.clan === 'Solitaire') {
    document.querySelector('input[name="faction-type"][value="solitaire"]').checked = true;
  } else if (fiche.clan === 'Domestique') {
    document.querySelector('input[name="faction-type"][value="domestique"]').checked = true;
  } else {
    document.querySelector('input[name="faction-type"][value="clan"]').checked = true;
    document.getElementById('oc-clan-select').value = fiche.clan || 'Clan de la Forêt';
  }
  toggleClanChoice();

  document.querySelector('#step-2 input').value = fiche.nom || '';
  document.querySelector('#step-2 select').value = fiche.rang || 'Guerrier';
  document.querySelectorAll('#step-3 input')[0].value = fiche.pelage || '';
  document.querySelectorAll('#step-3 input')[1].value = fiche.yeux || '';
  document.querySelectorAll('#step-4 input')[0].value = fiche.traits || '';
  document.querySelectorAll('#step-4 input')[1].value = fiche.qualites || '';
  document.querySelectorAll('#step-4 input')[2].value = fiche.defauts || '';
  document.querySelectorAll('#step-5 textarea')[0].value = fiche.origines || '';
  document.querySelectorAll('#step-5 textarea')[1].value = fiche.evenements || '';
  
  document.querySelectorAll('.comp-checkbox').forEach(cb => {
    cb.checked = fiche.competences_list ? fiche.competences_list.includes(cb.value) : false;
  });
  document.querySelector('#step-6 textarea').value = fiche.competences_details || '';
  document.querySelectorAll('#step-7 input')[0].value = fiche.objectifs_court || '';
  document.querySelectorAll('#step-7 input')[1].value = fiche.objectifs_long || '';
  document.querySelector('#step-7 textarea').value = fiche.reves || '';
  document.querySelector('#step-8 input').value = fiche.peurs || '';
  document.querySelector('#step-8 textarea').value = fiche.vulnerabilites || '';
  
  const previewContainer = document.getElementById('image-preview-container');
  if(previewContainer) {
    previewContainer.innerHTML = '';
    if (fiche.image_url) {
      fiche.image_url.split(',').forEach(url => {
        if(url.trim() !== '') {
          const img = document.createElement('img');
          img.src = url.trim();
          previewContainer.appendChild(img);
        }
      });
    }
  }
  
  document.getElementById('stat-force').value = fiche.stats_force || 1;
  document.getElementById('stat-agilite').value = fiche.stats_agilite || 1;
  document.getElementById('stat-endurance').value = fiche.stats_endurance || 1;
  document.getElementById('stat-ruse').value = fiche.stats_ruse || 1;
  document.getElementById('stat-charisme').value = fiche.stats_charisme || 1;
  updateStats();

  document.querySelector('[data-sub="create"]').click();
  currentStep = 1;
  updateWizard();
};

window.deleteFiche = async function(id) {
  if(confirm("Supprimer cette fiche ?")) {
    const { error } = await supabase.from('fiches_oc').delete().eq('id', id);
    if (error) alert("Erreur."); else loadMyFiches();
  }
};

let allValidatedFiches = [];
async function loadAllFiches() {
  const container = document.getElementById('all-fiches-container');
  if(!container) return;
  container.innerHTML = '<p style="text-align: center; color: gray;">Chargement...</p>';
  const { data: fiches, error } = await supabase.from('fiches_oc').select('*').eq('statut', 'Validée').order('date_creation', { ascending: false });
  
  if (error || !fiches || fiches.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: gray;">Aucune fiche validée.</p>';
    return;
  }
  allValidatedFiches = fiches;
  renderPublicFiches(fiches);
}

function renderPublicFiches(fiches) {
  const container = document.getElementById('all-fiches-container');
  if(!container) return;
  container.innerHTML = '';
  fiches.forEach(fiche => {
    let firstImg = "";
    if (fiche.image_url && fiche.image_url.trim() !== '') firstImg = fiche.image_url.split(',')[0].trim();
    let imageHtml = firstImg ? `<div class="card-image" style="background-image: url('${firstImg}')"></div>` : '';
    
    const card = document.createElement('div');
    card.className = 'public-fiche-card';
    card.innerHTML = `${imageHtml}<div class="card-content"><h3>${fiche.nom}</h3><div class="card-tags"><span class="tag">${fiche.clan}</span><span class="tag">${fiche.rang}</span></div><p class="card-bio">${fiche.origines ? fiche.origines.substring(0, 100) + '...' : 'Pas d\'histoire.'}</p></div>`;
    card.addEventListener('click', () => openFicheDetail(fiche));
    container.appendChild(card);
  });
}

const searchFiches = document.getElementById('search-fiches');
if(searchFiches) {
  searchFiches.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase();
    renderPublicFiches(allValidatedFiches.filter(f => f.nom.toLowerCase().includes(term)));
  });
}

function openFicheDetail(fiche) {
  currentRelationFicheId = fiche.id;
  document.getElementById('view-fiches').classList.remove('active');
  document.getElementById('view-fiche-detail').classList.add('active');
  window.scrollTo(0, 0);

  document.getElementById('detail-nom').textContent = fiche.nom;
  document.getElementById('detail-clan').textContent = fiche.clan;
  document.getElementById('detail-rang').textContent = fiche.rang;

  document.getElementById('detail-pelage').textContent = fiche.pelage || 'Non renseigné';
  document.getElementById('detail-yeux').textContent = fiche.yeux || 'Non renseigné';
  document.getElementById('detail-origines').textContent = fiche.origines || 'Non renseigné.';
  document.getElementById('detail-evenements').textContent = fiche.evenements || 'Non renseigné.';

  document.getElementById('detail-traits').textContent = fiche.traits || 'Non renseigné';
  document.getElementById('detail-qualites').textContent = fiche.qualites || 'Non renseigné';
  document.getElementById('detail-defauts').textContent = fiche.defauts || 'Non renseigné';
  document.getElementById('detail-obj-court').textContent = fiche.objectifs_court || 'Non renseigné';
  document.getElementById('detail-obj-long').textContent = fiche.objectifs_long || 'Non renseigné';
  document.getElementById('detail-reves').textContent = fiche.reves || 'Non renseigné';
  document.getElementById('detail-peurs').textContent = fiche.peurs || 'Non renseigné';
  document.getElementById('detail-vulnerabilites').textContent = fiche.vulnerabilites || 'Non renseigné';

  const compContainer = document.getElementById('detail-competences-list');
  if(compContainer) {
    compContainer.innerHTML = '';
    if (fiche.competences_list) {
      fiche.competences_list.split(',').forEach(comp => {
        if(comp.trim()) compContainer.innerHTML += `<span class="tag" style="background: rgba(251, 191, 36, 0.2); color: var(--accent);">${comp.trim()}</span>`;
      });
    }
  }
  
  const compDetails = document.getElementById('detail-competences-details');
  if(compDetails) compDetails.textContent = fiche.competences_details || 'Aucun détail.';

  const imgContainer = document.getElementById('detail-image');
  if(imgContainer) {
    if (fiche.image_url && fiche.image_url.trim() !== '') {
      imgContainer.style.backgroundImage = `url('${fiche.image_url.split(',')[0].trim()}')`;
      imgContainer.style.display = 'block';
    } else { imgContainer.style.display = 'none'; }
  }

  const stats = [
    { id: 'force', val: fiche.stats_force }, { id: 'agilite', val: fiche.stats_agilite },
    { id: 'endurance', val: fiche.stats_endurance }, { id: 'ruse', val: fiche.stats_ruse },
    { id: 'charisme', val: fiche.stats_charisme }
  ];
  stats.forEach(stat => {
    const val = stat.val || 0;
    const numEl = document.getElementById(`num-${stat.id}`);
    const barEl = document.getElementById(`bar-${stat.id}`);
    if(numEl) numEl.textContent = val;
    if(barEl) barEl.style.width = `${(val / 10) * 100}%`;
  });

  document.querySelectorAll('.detail-tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('.detail-tab-btn[data-dtab="histoire"]')?.classList.add('active');
  document.querySelectorAll('.dtab').forEach(t => t.classList.remove('active'));
  document.getElementById('dtab-histoire')?.classList.add('active');
}

document.querySelectorAll('.detail-tab-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.detail-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.dtab').forEach(t => t.classList.remove('active'));
    e.currentTarget.classList.add('active');
    document.getElementById(`dtab-${e.currentTarget.getAttribute('data-dtab')}`).classList.add('active');
  });
});

document.getElementById('btn-back-fiches')?.addEventListener('click', () => {
  document.getElementById('view-fiche-detail').classList.remove('active');
  document.getElementById('view-fiches').classList.add('active');
  document.querySelector('[data-sub="all"]')?.classList.add('active');
  document.getElementById('subview-all')?.classList.add('active');
});

// ==========================================
// --- RELATIONS ---
// ==========================================
async function loadMyRelations() {
  const container = document.getElementById('my-relations-container');
  if(!container) return;
  container.innerHTML = '<p style="text-align: center; color: gray;">Chargement...</p>';
  
  const { data: { user } } = await supabase.auth.getUser();
  const { data: tickets, error } = await supabase.from('tickets').select('*').eq('user_id', user.id).eq('type_ticket', 'relation').order('date_creation', { ascending: false });

  if (error || !tickets || tickets.length === 0) {
    container.innerHTML = '<p style="text-align: center; color: gray; margin-top: 20px;">Aucune demande pour le moment.</p>';
    return;
  }
  container.innerHTML = '';
  tickets.forEach(ticket => {
    const card = document.createElement('div');
    card.className = 'fiche-card';
    card.innerHTML = `<div class="fiche-card-header"><h4>${ticket.sujet}</h4><span class="status-badge status-attente">En attente</span></div><p style="font-size: 0.9rem; color: #cbd5e1;">${ticket.description.split('\n')[0]}</p>`;
    container.appendChild(card);
  });
}

document.getElementById('btn-new-relation')?.addEventListener('click', async () => {
  document.getElementById('relation-modal').classList.add('active');
  document.getElementById('rel-message').value = '';
  const { data: { user } } = await supabase.auth.getUser();
  
  const { data: mesFiches } = await supabase.from('fiches_oc').select('id, nom').eq('user_id', user.id).eq('statut', 'Validée');
  const selectSource = document.getElementById('rel-source');
  if(selectSource) {
    selectSource.innerHTML = '<option value="">Choisir ton personnage...</option>';
    if (mesFiches && mesFiches.length > 0) mesFiches.forEach(f => selectSource.innerHTML += `<option value="${f.id}">${f.nom}</option>`);
    else selectSource.innerHTML = '<option value="">Aucune fiche validée</option>';
  }

  const { data: autresFiches } = await supabase.from('fiches_oc').select('id, nom').eq('statut', 'Validée');
  const selectCible = document.getElementById('rel-cible');
  if(selectCible) {
    selectCible.innerHTML = '<option value="">Choisir le personnage ciblé...</option>';
    if (autresFiches && autresFiches.length > 0) autresFiches.forEach(f => selectCible.innerHTML += `<option value="${f.id}">${f.nom}</option>`);
  }
});

document.getElementById('btn-close-relation')?.addEventListener('click', () => document.getElementById('relation-modal').classList.remove('active'));

document.getElementById('btn-submit-relation')?.addEventListener('click', async () => {
  const sourceId = document.getElementById('rel-source').value;
  const cibleId = document.getElementById('rel-cible').value;
  const type = document.getElementById('rel-type').value;
  const message = document.getElementById('rel-message').value;

  if (!sourceId || !cibleId || !message) { alert("Remplis tous les champs."); return; }
  if (sourceId === cibleId) { alert("Impossible de lier un personnage à lui-même !"); return; }

  const { data: { user } } = await supabase.auth.getUser();
  const { data: ficheSource } = await supabase.from('fiches_oc').select('nom').eq('id', sourceId).single();
  const { data: ficheCible } = await supabase.from('fiches_oc').select('nom').eq('id', cibleId).single();

  const sujet = `Relation: ${ficheSource.nom} & ${ficheCible.nom}`;
  const description = `Type de lien : ${type}\n\nMessage : ${message}`;

  const { error } = await supabase.from('tickets').insert({ user_id: user.id, type_ticket: 'relation', sujet: sujet, description: description });

  if (error) { alert("Erreur : " + error.message); } 
  else {
    document.getElementById('relation-modal').classList.remove('active');
    const toast = document.getElementById('toast-success');
    if(toast) {
      toast.querySelector('h4').textContent = "Demande envoyée !"; toast.querySelector('p').textContent = "Le staff va valider.";
      toast.classList.remove('hidden'); setTimeout(() => toast.classList.add('show'), 50); setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.classList.add('hidden'), 500); }, 5000);
    }
    loadMyRelations();
  }
});

// ==========================================
// --- PROFIL ---
// ==========================================
async function loadProfil() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const discordPseudo = user.user_metadata.full_name || user.user_metadata.user_name || "Joueur";

  const userEl = document.getElementById('profile-username');
  if(userEl) userEl.textContent = discordPseudo;
  
  const avatarEl = document.getElementById('profile-avatar');
  if(avatarEl) avatarEl.src = user.user_metadata.avatar_url || "https://cdn.discordapp.com/embed/avatars/0.png";

  let { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  
  if (!profile) { 
    const { data: newProfile } = await supabase.from('profiles').insert({ 
      id: user.id, 
      discord_pseudo: discordPseudo 
    }).select().single(); 
    profile = newProfile; 
  } else if (profile.discord_pseudo !== discordPseudo) {
    await supabase.from('profiles').update({ discord_pseudo: discordPseudo }).eq('id', user.id);
    profile.discord_pseudo = discordPseudo;
  }

  const roleApp = profile?.role_app || 'JOUEUR';
  const roleRp = profile?.role_rp || 'Aucun';
  const clan = profile?.clan || 'Aucun';

  const appBadge = document.getElementById('profile-app-badge');
  if (appBadge) appBadge.textContent = `APP: ${roleApp}`;
  const rpBadge = document.getElementById('profile-rp-badge');
  if (rpBadge) rpBadge.textContent = `RP: ${roleRp}`;
  const clanBadge = document.getElementById('profile-clan-badge');
  if (clanBadge) clanBadge.textContent = `Clan: ${clan}`;

  const pts = profile ? profile.reputation_points : 0;
  let title = "Inconnu", nextThreshold = 25;
  if (pts >= 25 && pts < 50) { title = "Loyal"; nextThreshold = 50; }
  else if (pts >= 50 && pts < 80) { title = "Fiable"; nextThreshold = 80; }
  else if (pts >= 80 && pts < 120) { title = "Respecté"; nextThreshold = 120; }
  else if (pts >= 120 && pts < 170) { title = "Vétéran"; nextThreshold = 170; }
  else if (pts >= 170 && pts < 230) { title = "Stratège"; nextThreshold = 230; }
  else if (pts >= 230 && pts < 300) { title = "Légende"; nextThreshold = 300; }
  else if (pts >= 300 && pts < 400) { title = "Étoile Vivante"; nextThreshold = 400; }
  else if (pts >= 400 && pts < 500) { title = "Immortel"; nextThreshold = 500; }
  else if (pts >= 500) { title = "Au-delà des Lunes"; nextThreshold = 500; }

  const ptsEl = document.getElementById('profile-rep-points');
  if(ptsEl) ptsEl.textContent = `${pts} pts`;
  const repTitleEl = document.getElementById('profile-rep-title');
  if(repTitleEl) repTitleEl.textContent = title;
  const repFillEl = document.getElementById('profile-rep-fill');
  if(repFillEl) repFillEl.style.width = `${Math.min((pts / nextThreshold) * 100, 100)}%`;
  const repNextEl = document.getElementById('profile-rep-next');
  if(repNextEl) repNextEl.textContent = `Prochain rang : ${nextThreshold} pts`;

  const banner = document.getElementById('profile-banner');
  if (banner) {
    if (profile && profile.banner_url) banner.style.backgroundImage = `url('${profile.banner_url}')`; 
    else banner.style.backgroundImage = `url('https://images.unsplash.com/photo-1519681393784-d120267933ba?q=80&w=1000&auto=format&fit=crop')`;
  }

  const { data: fiches } = await supabase.from('fiches_oc').select('nom, image_url, statut').eq('user_id', user.id);
  const ocContainer = document.getElementById('profile-oc-preview');
  if(ocContainer) {
    ocContainer.innerHTML = ''; 
    const countEl = document.getElementById('profile-oc-count');
    if(countEl) countEl.textContent = `${fiches ? fiches.length : 0} / 5`;

    if (fiches && fiches.length > 0) {
      fiches.forEach(fiche => {
        let firstImg = "https://cdn.discordapp.com/embed/avatars/0.png";
        if (fiche.image_url && fiche.image_url.trim() !== '') firstImg = fiche.image_url.split(',')[0].trim();
        const safeName = (fiche.nom || 'OC').split(' ')[0].replace(/[<>&"']/g, '');
        ocContainer.innerHTML += `
          <div style="display: flex; flex-direction: column; align-items: center; cursor: pointer;" 
               onclick="document.querySelector('#screen-app .bottom-nav .nav-btn[data-target=&quot;fiches&quot;]').click()">
            <div style="width: 50px; height: 50px; border-radius: 50%; background-image: url('${firstImg}'); background-size: cover; background-position: center; border: 2px solid ${fiche.statut === 'Validée' ? '#10b981' : '#fbbf24'};"></div>
            <span style="font-size: 0.7rem; margin-top: 5px; color: white;">${safeName}</span>
          </div>`;
      });
    } else { ocContainer.innerHTML = '<p style="color: gray; font-size: 0.9rem;">Aucune fiche.</p>'; }
  }

  window.updatePlusMenu(roleApp, roleRp);
}

window.updatePlusMenu = function(roleApp, roleRp) {
  const btnChef = document.getElementById('btn-plus-chef');
  const btnAdmin = document.getElementById('btn-plus-admin');
  const btnDev = document.getElementById('btn-plus-dev');

  const app = (roleApp || 'JOUEUR').toUpperCase().trim();
  const rp = (roleRp || 'Aucun').toLowerCase().trim();

  if (btnChef) btnChef.style.display = (rp.includes('chef') || rp.includes('lieutenant')) ? 'flex' : 'none';
  if (btnAdmin) btnAdmin.style.display = (app === 'ADMIN' || app === 'MJ') ? 'flex' : 'none';
  if (btnDev) {
    btnDev.style.display = (app === 'DEV') ? 'flex' : 'none';
    if (btnAdmin && app === 'DEV') btnAdmin.style.display = 'flex';
  }
};

document.getElementById('btn-logout')?.addEventListener('click', async () => { 
  await supabase.auth.signOut(); 
  window.location.reload(); 
});

// ==========================================
// --- PANEL DE GESTION RP (CHEF) ---
// ==========================================
document.getElementById('btn-close-rp-panel')?.addEventListener('click', () => {
  document.getElementById('rp-panel-modal').classList.remove('active');
});

async function openRpPanel() {
  document.getElementById('rp-panel-modal').classList.add('active');
  const container = document.getElementById('rp-members-list');
  if(!container) return;
  container.innerHTML = '<p style="color: gray; text-align: center;">Chargement des membres...</p>';

  const { data: { user } } = await supabase.auth.getUser();
  
  let { data: profile } = await supabase.from('profiles').select('clan').eq('id', user.id).single();
  const monClan = profile?.clan;

  if (!monClan || monClan === 'Aucun') {
    container.innerHTML = '<p style="color: red; text-align: center;">Tu n\'as pas de clan attribué dans ton profil.</p>';
    return;
  }

  const { data: membres, error } = await supabase.from('fiches_oc').select('id, nom, rang, user_id, image_url').eq('clan', monClan).eq('statut', 'Validée');

  if (error || !membres || membres.length === 0) {
    container.innerHTML = `<p style="color: gray; text-align: center;">Aucun membre validé dans le ${monClan}.</p>`;
    return;
  }

  container.innerHTML = '';
  membres.forEach(membre => {
    const isSelf = membre.user_id === user.id;
    let firstImg = "https://cdn.discordapp.com/embed/avatars/0.png";
    if (membre.image_url && membre.image_url.trim() !== '') firstImg = membre.image_url.split(',')[0].trim();

    const card = document.createElement('div');
    card.className = 'fiche-card';
    card.style.padding = '15px';
    card.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <div style="display: flex; gap: 10px; align-items: center;">
          <div style="width: 40px; height: 40px; border-radius: 50%; background-image: url('${firstImg}'); background-size: cover; background-position: center; border: 1px solid var(--accent);"></div>
          <div>
            <h4 style="font-family: var(--font-title); color: var(--accent); font-size: 1.1rem; margin: 0;">${membre.nom}</h4>
            <span style="font-size: 0.8rem; color: gray;">Rang : ${membre.rang}</span>
          </div>
        </div>
        ${!isSelf ? `
        <div style="display: flex; gap: 5px;">
          <button class="btn-action btn-modifier" style="font-size: 0.7rem; padding: 5px 10px;" onclick="promoteMember('${membre.id}')">Promouvoir</button>
          <button class="btn-action btn-supprimer" style="font-size: 0.7rem; padding: 5px 10px;" onclick="exileMember('${membre.id}')">Exiler</button>
        </div>` : '<span style="font-size: 0.8rem; color: var(--accent); font-weight: bold;">(Vous)</span>'}
      </div>
    `;
    container.appendChild(card);
  });
}

window.promoteMember = async function(ficheId) {
  const newRang = prompt(`Quel est le nouveau rang de ce membre ? (ex: Guerrier, Lieutenant, Guérisseur...)`);
  if (newRang) {
    const { error } = await supabase.from('fiches_oc').update({ rang: newRang }).eq('id', ficheId);
    if (error) alert("Erreur : " + error.message);
    else { alert("Rang mis à jour !"); openRpPanel(); }
  }
};

window.exileMember = async function(ficheId) {
  if (confirm("⚠️ Es-tu sûr de vouloir exiler ce membre ? Il deviendra Solitaire.")) {
    const { error } = await supabase.from('fiches_oc').update({ clan: 'Solitaire', rang: 'Solitaire' }).eq('id', ficheId);
    if (error) alert("Erreur : " + error.message);
    else { alert("Membre exilé !"); openRpPanel(); }
  }
};

// ==========================================
// --- CARTE INTERACTIVE ---
// ==========================================
setTimeout(() => {
  const mapContent = document.getElementById('map-content');
  if (mapContent && typeof Panzoom !== 'undefined') {
    const panzoom = Panzoom(mapContent, { maxScale: 4, minScale: 1, startScale: 1, contain: 'outside', cursor: 'grab' });
    document.getElementById('map-viewport')?.addEventListener('wheel', panzoom.zoomWithWheel);
  }
}, 500);

const mapSheetHTML = `
  <div class="map-sheet-overlay" id="map-sheet-overlay">
    <div class="map-sheet" id="map-sheet">
      <div class="sheet-drag-handle"></div>
      <h3 id="sheet-title">Nom du lieu</h3>
      <p id="sheet-desc">Description...</p>
      <button type="button" class="btn-close-sheet" id="btn-close-sheet">Fermer</button>
    </div>
  </div>
`;
document.body.insertAdjacentHTML('beforeend', mapSheetHTML);

const lieuxData = {
  foret: { titre: "Clan de la Forêt", desc: "Discrets, furtifs et connectés à la nature. Ils préfèrent l'ombre des arbres et n'aiment pas les conflits ouverts." },
  brume: { titre: "Clan de la Brume", desc: "Mystérieux et proches des esprits. Vivant dans les marais, ils connaissent les poisons et les plantes rares." },
  zenith: { titre: "Clan du Zénith", desc: "Sages, observateurs et proches du ciel. Ils se croient investis d'une mission spirituelle et veillent sur l'équilibre." },
  pluie: { titre: "Clan de la Pluie", desc: "Agiles, imprévisibles et rapides. Maîtres des embuscades, ils utilisent l'eau et la boue pour surprendre leurs ennemis." },
  ile: { titre: "Île Lunaire", desc: "Au centre du grand lac, reliée par deux ponts dont un en ruine. C'est ici que se déroulent les grandes assemblées entre les clans." },
  source: { titre: "Source Lunaire", desc: "Une grotte souterraine sacrée. Ses eaux cristallines brillent comme des étoiles." },
  gare: { titre: "Gare Abandonnée", desc: "De vieux rails rouillés perdus dans la nature." },
  ville: { titre: "La Ville", desc: "Une petite cité humaine cachée derrière les montagnes du Zénith." }
};

document.querySelectorAll('.map-pin').forEach(pin => {
  pin.addEventListener('click', (e) => {
    const data = lieuxData[e.currentTarget.getAttribute('data-lieu')];
    if (data) {
      document.getElementById('sheet-title').textContent = data.titre;
      document.getElementById('sheet-desc').textContent = data.desc;
      document.getElementById('map-sheet-overlay').classList.add('active');
    }
  });
});
document.getElementById('btn-close-sheet')?.addEventListener('click', () => document.getElementById('map-sheet-overlay').classList.remove('active'));
document.getElementById('map-sheet-overlay')?.addEventListener('click', (e) => { if (e.target.id === 'map-sheet-overlay') e.target.classList.remove('active'); });

// ==========================================
// --- SUPPORT (TICKETS) ---
// ==========================================
document.getElementById('btn-floating-support')?.addEventListener('click', () => { 
  document.getElementById('support-modal').classList.add('active'); 
  document.getElementById('support-menu-view').style.display = 'block'; 
  document.getElementById('support-form-view').style.display = 'none'; 
});
document.getElementById('btn-close-support')?.addEventListener('click', () => { document.getElementById('support-modal').classList.remove('active'); });
document.getElementById('btn-back-support')?.addEventListener('click', () => { 
  document.getElementById('support-menu-view').style.display = 'block'; 
  document.getElementById('support-form-view').style.display = 'none'; 
});

window.openSupportForm = function(type) {
  currentTicketType = type;
  document.getElementById('support-menu-view').style.display = 'none';
  document.getElementById('support-form-view').style.display = 'block';
  const formFields = document.getElementById('dynamic-form-fields');
  const formTitle = document.getElementById('support-form-title');
  let html = "";
  if (type === 'faction') { formTitle.textContent = "Créer une Faction"; html = `<div class="form-group"><label>Nom</label><input type="text" id="t-faction-nom" required /></div><div class="form-group"><label>Type</label><select id="t-faction-type"><option>Clan</option><option>Tribu</option></select></div><div class="form-group"><label>Territoire</label><input type="text" id="t-faction-territoire" /></div><div class="form-group"><label>Membres</label><input type="text" id="t-faction-membres" /></div><div class="form-group"><label>Lore</label><textarea id="t-faction-lore"></textarea></div>`; } 
  else if (type === 'famille') { formTitle.textContent = "Créer une Famille"; html = `<div class="form-group"><label>Nom</label><input type="text" id="t-famille-nom" required /></div><div class="form-group"><label>Membres</label><input type="text" id="t-famille-membres" /></div><div class="form-group"><label>Lien Clan</label><input type="text" id="t-famille-clan" /></div><div class="form-group"><label>Histoire</label><textarea id="t-famille-histoire"></textarea></div>`; }
  else if (type === 'bug') { formTitle.textContent = "Signaler un Bug"; html = `<div class="form-group"><label>Titre</label><input type="text" id="t-bug-titre" required /></div><div class="form-group"><label>Appareil</label><select id="t-bug-appareil"><option>Mobile</option><option>PC</option></select></div><div class="form-group"><label>Description</label><textarea id="t-bug-desc"></textarea></div>`; }
  else if (type === 'suggestion') { formTitle.textContent = "Suggestion"; html = `<div class="form-group"><label>Titre</label><input type="text" id="t-sugg-titre" required /></div><div class="form-group"><label>Catégorie</label><select id="t-sugg-cat"><option>Site</option><option>RP</option></select></div><div class="form-group"><label>Idée</label><textarea id="t-sugg-desc"></textarea></div>`; }
  else if (type === 'joueur') { formTitle.textContent = "Signaler un Joueur"; html = `<div class="form-group"><label>Pseudo</label><input type="text" id="t-joueur-pseudo" required /></div><div class="form-group"><label>Motif</label><select id="t-joueur-motif"><option>HRP</option><option>Harcèlement</option></select></div><div class="form-group"><label>Description</label><textarea id="t-joueur-desc"></textarea></div>`; }
  else if (type === 'staff') { formTitle.textContent = "Rejoindre le Staff"; html = `<div class="form-group"><label>Pseudo</label><input type="text" id="t-staff-pseudo" required /></div><div class="form-group"><label>Âge</label><input type="text" id="t-staff-age" required /></div><div class="form-group"><label>Poste</label><select id="t-staff-poste"><option>Modérateur</option><option>MJ</option></select></div><div class="form-group"><label>Motivations</label><textarea id="t-staff-motiv"></textarea></div><div class="form-group"><label>Dispo</label><input type="text" id="t-staff-dispo" /></div>`; }
  formFields.innerHTML = html;
};

document.getElementById('btn-submit-ticket')?.addEventListener('click', async () => {
  let sujet = "", description = "";
  try {
    if (currentTicketType === 'faction') { sujet = "Faction: " + document.getElementById('t-faction-nom').value; description = `Type: ${document.getElementById('t-faction-type').value}\nMembres: ${document.getElementById('t-faction-membres').value}\n\n${document.getElementById('t-faction-lore').value}`; } 
    else if (currentTicketType === 'famille') { sujet = "Famille: " + document.getElementById('t-famille-nom').value; description = `Membres: ${document.getElementById('t-famille-membres').value}\n\n${document.getElementById('t-famille-histoire').value}`; }
    else if (currentTicketType === 'bug') { sujet = "Bug: " + document.getElementById('t-bug-titre').value; description = `Appareil: ${document.getElementById('t-bug-appareil').value}\n\n${document.getElementById('t-bug-desc').value}`; }
    else if (currentTicketType === 'suggestion') { sujet = "Suggestion: " + document.getElementById('t-sugg-titre').value; description = `Catégorie: ${document.getElementById('t-sugg-cat').value}\n\n${document.getElementById('t-sugg-desc').value}`; }
    else if (currentTicketType === 'joueur') { sujet = "Signalement: " + document.getElementById('t-joueur-pseudo').value; description = `Motif: ${document.getElementById('t-joueur-motif').value}\n\n${document.getElementById('t-joueur-desc').value}`; }
    else if (currentTicketType === 'staff') { sujet = "Candidature: " + document.getElementById('t-staff-pseudo').value; description = `Age: ${document.getElementById('t-staff-age').value}\nPoste: ${document.getElementById('t-staff-poste').value}\n\n${document.getElementById('t-staff-motiv').value}`; }
  } catch(e) { alert("Remplis les champs."); return; }

  if (!sujet || sujet.endsWith(':')) { alert("Remplis le titre."); return; }

  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from('tickets').insert({ user_id: user.id, type_ticket: currentTicketType, sujet: sujet, description: description });
  if (error) { alert("Erreur : " + error.message); } 
  else {
    document.getElementById('support-modal').classList.remove('active');
    const toast = document.getElementById('toast-success');
    if(toast) {
      toast.querySelector('h4').textContent = "Ticket envoyé !";
      toast.classList.remove('hidden'); 
      setTimeout(() => toast.classList.add('show'), 50); 
      setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.classList.add('hidden'), 500); }, 5000);
    }
  }
});

// ==========================================
// --- PARAMÈTRES ---
// ==========================================
const settingsModal = document.getElementById('settings-modal');
document.getElementById('btn-open-settings')?.addEventListener('click', () => settingsModal.classList.add('active'));
document.getElementById('btn-close-settings')?.addEventListener('click', () => settingsModal.classList.remove('active'));

document.getElementById('btn-open-credits')?.addEventListener('click', () => {
  settingsModal.classList.remove('active'); 
  screenApp.classList.remove('active'); 
  screenCredits.classList.add('active');
  const btnContinue = document.getElementById('btn-continue-credits');
  if(btnContinue) {
    btnContinue.textContent = "Retour à l'application";
    btnContinue.onclick = () => { 
      screenCredits.classList.remove('active'); 
      screenApp.classList.add('active'); 
      btnContinue.textContent = "Entrer dans les Terres du Crépuscule"; 
      btnContinue.onclick = null; 
      showApp();
    };
  }
});

// ==========================================
// --- BASCULE VERS LES PANELS ---
// ==========================================
document.getElementById('btn-quit-admin')?.addEventListener('click', () => {
  screenAdmin.classList.remove('active');
  screenApp.classList.add('active');
  document.querySelectorAll('#screen-app .bottom-nav:not(.admin-nav) .nav-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('#screen-app .bottom-nav:not(.admin-nav) .nav-btn[data-target="plus"]')?.classList.add('active');
  document.querySelectorAll('#screen-app .view').forEach(v => v.classList.remove('active'));
  document.getElementById('view-plus').classList.add('active');
});

document.getElementById('btn-quit-dev')?.addEventListener('click', () => {
  screenDev.classList.remove('active');
  screenApp.classList.add('active');
  document.querySelectorAll('#screen-app .bottom-nav:not(.admin-nav) .nav-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('#screen-app .bottom-nav:not(.admin-nav) .nav-btn[data-target="plus"]')?.classList.add('active');
  document.querySelectorAll('#screen-app .view').forEach(v => v.classList.remove('active'));
  document.getElementById('view-plus').classList.add('active');
});

document.getElementById('btn-quit-panel-plus')?.addEventListener('click', () => {
  document.getElementById('screen-panel-plus').classList.remove('active');
  screenApp.classList.add('active');
  document.getElementById('view-plus').classList.add('active');
});
document.getElementById('btn-quit-panel-clan')?.addEventListener('click', () => {
  document.getElementById('screen-panel-clan').classList.remove('active');
  screenApp.classList.add('active');
  document.getElementById('view-plus').classList.add('active');
});
document.getElementById('btn-quit-panel-chef')?.addEventListener('click', () => {
  document.getElementById('screen-panel-chef').classList.remove('active');
  screenApp.classList.add('active');
  document.getElementById('view-plus').classList.add('active');
});

// ==========================================
// --- ADMIN : FICHES, MEMBRES, TICKETS ---
// ==========================================
document.querySelectorAll('[data-admin-target]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('[data-admin-target]').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    document.querySelectorAll('#screen-admin .view').forEach(v => v.classList.remove('active'));
    
    const target = e.currentTarget.getAttribute('data-admin-target');
    document.getElementById(`admin-view-${target}`).classList.add('active');

    if (target === 'calendrier') loadAdminEvents();
  });
});

async function loadAdminFiches() {
  const container = document.getElementById('admin-fiches-list');
  if(!container) return;
  container.innerHTML = '<p style="color: gray;">Chargement...</p>';
  
  const { data: fiches, error } = await supabase.from('fiches_oc').select('*').eq('statut', 'En attente');

  if (error) { container.innerHTML = '<p style="color: red;">Erreur de chargement.</p>'; return; }
  if (!fiches || fiches.length === 0) { container.innerHTML = '<p style="color: #10b981;">Aucune fiche en attente.</p>'; return; }
  
  container.innerHTML = '';
  fiches.forEach(fiche => {
    container.innerHTML += `
      <div class="profile-card" style="margin-bottom: 10px;">
        <h4 style="color: var(--accent); margin-bottom: 5px;">${fiche.nom} <span style="font-size: 0.7rem; color: gray;">(${fiche.clan})</span></h4>
        <p style="font-size: 0.8rem; color: #cbd5e1; margin-bottom: 10px;">Créée par l'ID : ${fiche.user_id.substring(0, 8)}...</p>
        <div style="display: flex; gap: 10px; margin-top: 10px;">
          <button class="btn-action" style="background: rgba(16, 185, 129, 0.2); color: #10b981;" onclick="validerFicheAdmin('${fiche.id}')">✅ Valider</button>
          <button class="btn-action" style="background: rgba(239, 68, 68, 0.2); color: #ef4444;" onclick="refuserFicheAdmin('${fiche.id}')">❌ Refuser</button>
        </div>
      </div>
    `;
  });
}

window.validerFicheAdmin = async function(id) { 
  const { data: fiche } = await supabase.from('fiches_oc').select('nom, user_id').eq('id', id).single();
  await supabase.from('fiches_oc').update({ statut: 'Validée' }).eq('id', id); 
  
  if (fiche && fiche.user_id) {
    try {
      await fetch("https://lrkiivqbnkkduxfcrbjn.supabase.co/functions/v1/rapid-action", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_ANON_KEY}` },
        body: JSON.stringify({
          title: "Fiche Validée ! 🎉",
          message: `La fiche de ${fiche.nom} a été acceptée ! Tu peux commencer à RP.`,
          url: `${window.location.origin}/?view=fiches`,
          target_user_id: fiche.user_id
        })
      });
    } catch (err) { console.error("Erreur notif :", err); }
  }
  loadAdminFiches(); 
};
window.refuserFicheAdmin = async function(id) { 
  await supabase.from('fiches_oc').update({ statut: 'Refusée' }).eq('id', id); 
  loadAdminFiches(); 
};

async function loadAdminMembres() {
  const container = document.getElementById('admin-membres-list');
  if(!container) return;
  container.innerHTML = '<p style="color: gray;">Chargement...</p>';
  
  const { data: profils } = await supabase.from('profiles').select('*');
  if (!profils || profils.length === 0) { container.innerHTML = '<p style="color: gray;">Aucun membre.</p>'; return; }
  
  container.innerHTML = '';
  profils.forEach(profil => {
    container.innerHTML += `
      <div class="profile-card" style="margin-bottom: 10px;">
        <p style="font-size: 0.8rem; color: gray; margin-bottom: 5px;">ID: ${profil.id.substring(0, 8)}... | Pseudo: <strong style="color: #fff;">${profil.discord_pseudo || 'Non renseigné'}</strong></p>
        <div style="display: flex; gap: 10px; margin-bottom: 10px; flex-wrap: wrap;">
          <p style="margin: 0; font-size: 0.85rem;"><strong>Rôle APP :</strong> ${profil.role_app || 'JOUEUR'}</p>
          <p style="margin: 0; font-size: 0.85rem;"><strong>Rôle RP :</strong> ${profil.role_rp || 'Aucun'}</p>
          <p style="margin: 0; font-size: 0.85rem;"><strong>Clan :</strong> ${profil.clan || 'Aucun'}</p>
        </div>
        <div style="display: flex; gap: 5px; flex-wrap: wrap;">
          <button class="btn-action btn-modifier" onclick="changerRoleApp('${profil.id}')">Modif APP</button>
          <button class="btn-action btn-modifier" onclick="changerRoleRP('${profil.id}')">Modif RP</button>
          <button class="btn-action btn-modifier" onclick="changerClan('${profil.id}')">Modif Clan</button>
          <button class="btn-action btn-modifier" onclick="openReputationModal('${profil.id}')" style="background: rgba(251, 191, 36, 0.2); color: #fbbf24;">⚖️ Réputation</button>
        </div>
      </div>
    `;
  });
}

window.changerRoleRP = async function(id) {
  const newRole = prompt("Nouveau rôle RP (Chef, Guérisseur, Guerrier...) :");
  if (newRole) { await supabase.from('profiles').update({ role_rp: newRole }).eq('id', id); loadAdminMembres(); }
};
window.changerClan = async function(id) {
  const newClan = prompt("Nouveau Clan (Forêt, Pluie, Zénith, Brume, Solitaire...) :");
  if (newClan) { await supabase.from('profiles').update({ clan: newClan }).eq('id', id); loadAdminMembres(); }
};
window.changerRoleApp = async function(id) {
  const newRole = prompt("Nouveau rôle APP (ADMIN, MJ, JOUEUR, DEV) :");
  if (newRole) { await supabase.from('profiles').update({ role_app: newRole.toUpperCase() }).eq('id', id); loadAdminMembres(); }
};

async function loadAdminTickets() {
  const container = document.getElementById('admin-tickets-list');
  if(!container) return;
  const { data: tickets } = await supabase.from('tickets').select('*').order('date_creation', { ascending: false });
  if (!tickets || tickets.length === 0) { container.innerHTML = '<p style="color: gray;">Aucun ticket.</p>'; return; }
  
  container.innerHTML = '';
  tickets.forEach(t => {
    container.innerHTML += `
      <div class="profile-card" style="margin-bottom: 10px; border-left: 3px solid var(--accent); cursor: pointer;" onclick="openTicketChat('${t.id}', true)">
        <h4 style="font-size: 1rem; color: #fff;">${t.sujet} <span style="font-size: 0.7rem; color: gray;">[${t.statut || 'Ouvert'}]</span></h4>
        <p style="font-size: 0.8rem; color: var(--text-dim); margin-top: 5px;">Type: ${t.type_ticket}</p>
        <p style="color: var(--accent); font-size: 0.8rem; margin-top: 5px; font-weight: bold;">👉 Clique pour ouvrir la discussion</p>
      </div>
    `;
  });
}

// ==========================================
// --- TEMPS RP ---
// ==========================================
async function loadTempsRP() {
  const { data } = await supabase.from('config').select('*');
  if (!data) return;

  let saison = "Automne", lune = "Lune des Feuilles Mortes", meteo = "☀️ Ensoleillé";
  data.forEach(item => {
    if (item.key === 'saison') saison = item.value;
    if (item.key === 'lune') lune = item.value;
    if (item.key === 'meteo') meteo = item.value;
  });

  const displaySaison = document.getElementById('display-saison');
  const displayLune = document.getElementById('display-lune');
  const displayMeteo = document.getElementById('display-meteo');
  if (displaySaison) displaySaison.textContent = saison;
  if (displayLune) displayLune.textContent = lune;
  if (displayMeteo) displayMeteo.textContent = meteo;

  const adminSaison = document.getElementById('admin-saison-select');
  const adminLune = document.getElementById('admin-lune-input');
  const adminMeteo = document.getElementById('admin-meteo-select');
  if (adminSaison) adminSaison.value = saison;
  if (adminLune) adminLune.value = lune;
  if (adminMeteo) adminMeteo.value = meteo;
}

window.updateTempsRP = async function() {
  const newSaison = document.getElementById('admin-saison-select').value;
  const newLune = document.getElementById('admin-lune-input').value;
  const newMeteo = document.getElementById('admin-meteo-select').value;

  if (!newLune) return alert("Écris le nom de la lune.");

  const { error } = await supabase.from('config').upsert([
    { key: 'saison', value: newSaison },
    { key: 'lune', value: newLune },
    { key: 'meteo', value: newMeteo }
  ]);

  if (error) alert("Erreur : " + error.message);
  else { alert("Temps RP mis à jour !"); loadTempsRP(); }
};

// ==========================================
// --- ACTUALITÉS ---
// ==========================================
window.publierActu = async function() {
  const titre = document.getElementById('admin-actu-titre').value;
  const auteur = document.getElementById('admin-actu-auteur').value || 'Moonlight Studio';
  const contenu = document.getElementById('admin-actu-input').value;
  const sous = document.getElementById('admin-actu-sous').value;
  const couleur = document.getElementById('admin-actu-couleur').value;
  
  if (!contenu) return alert("Écris une description.");
  
  const { error } = await supabase.from('actualites').insert({ titre, auteur, contenu, sous_description: sous, couleur });
  
  if (error) { alert(error.message); } 
  else {
    try {
      await fetch("https://lrkiivqbnkkduxfcrbjn.supabase.co/functions/v1/rapid-action", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_ANON_KEY}` },
        body: JSON.stringify({
          title: titre || "Nouvelle actualité !",
          message: contenu.substring(0, 100) + "...",
          url: `${window.location.origin}/?view=accueil`
        })
      });
    } catch (err) { console.error("Erreur réseau :", err); }

    document.getElementById('admin-actu-titre').value = '';
    document.getElementById('admin-actu-input').value = '';
    document.getElementById('admin-actu-sous').value = '';
    alert("Message publié et notification envoyée à tous les joueurs !");
    loadActualites();
  }
};

async function loadActualites() {
  const container = document.getElementById('actualites-container');
  if (!container) return;
  
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  
  const { data: profile } = await supabase.from('profiles').select('clan, role_app').eq('id', user.id).maybeSingle();
  const monClan = profile ? profile.clan : 'Aucun';
  const isAdmin = profile && (profile.role_app === 'ADMIN' || profile.role_app === 'MJ');

  const { data } = await supabase.from('actualites').select('*').order('date_publication', { ascending: false }).limit(10);
  if (!data || data.length === 0) { container.innerHTML = ''; return; }

  const actusVisibles = data.filter(actu => {
    if (!actu.clan_cible || actu.clan_cible === 'null' || actu.clan_cible === '') return true; 
    return actu.clan_cible === monClan; 
  });

  if (actusVisibles.length === 0) { container.innerHTML = ''; return; }

  container.innerHTML = actusVisibles.map(actu => `
    <div class="embed-card" style="border-left-color: ${actu.couleur || 'var(--accent)'}; position: relative;">
      <div class="embed-header" style="color: ${actu.couleur || 'var(--accent)'};">📢 ${actu.auteur || 'Moonlight Studio'}</div>
      ${actu.titre ? `<div class="embed-title" style="color: ${actu.couleur || 'var(--accent)'};">${actu.titre}</div>` : ''}
      <div class="embed-desc">${actu.contenu}</div>
      ${actu.sous_description ? `<div style="font-size: 0.75rem; color: gray; margin-top: 10px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 5px;">${actu.sous_description}</div>` : ''}
      ${isAdmin ? `<div style="margin-top: 15px; text-align: right;"><button class="btn-action btn-supprimer" style="padding: 5px 15px; font-size: 0.75rem;" data-id="${actu.id}" onclick="supprimerElement(this, 'actualites')">🗑️ Supprimer</button></div>` : ''}
    </div>
  `).join('');
}

// ==========================================
// --- CHRONIQUES ---
// ==========================================
window.publierChronique = async function() {
  const titre = document.getElementById('admin-chro-titre').value;
  const auteur = document.getElementById('admin-chro-auteur').value || 'Maître du Jeu';
  const contenu = document.getElementById('admin-chro-contenu').value;
  const sous = document.getElementById('admin-chro-sous').value;
  const couleur = document.getElementById('admin-chro-couleur').value;
  
  if (!titre || !contenu) return alert("Remplis le titre et la description.");
  
  const { error } = await supabase.from('chroniques').insert({ titre, auteur, contenu, sous_description: sous, couleur });
  if (error) alert(error.message);
  else {
    document.getElementById('admin-chro-titre').value = '';
    document.getElementById('admin-chro-contenu').value = '';
    document.getElementById('admin-chro-sous').value = '';
    alert("Chronique publiée !");
    loadChroniques();
  }
};

async function loadChroniques() {
  const container = document.getElementById('chroniques-container');
  if (!container) return;

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const { data: profile } = await supabase.from('profiles').select('role_app').eq('id', user.id).maybeSingle();
  const isAdmin = profile && (profile.role_app === 'ADMIN' || profile.role_app === 'MJ');

  const { data } = await supabase.from('chroniques').select('*').order('date_publication', { ascending: false });
  if (!data || data.length === 0) { container.innerHTML = '<p style="color: gray; text-align: center;">Aucune chronique pour le moment.</p>'; return; }

  container.innerHTML = data.map(chro => `
    <div class="embed-card" style="border-left-color: ${chro.couleur || 'var(--accent)'}; position: relative;">
      <div class="embed-header" style="color: ${chro.couleur || 'var(--accent)'};">📜 ${chro.auteur || 'Maître du Jeu'}</div>
      <div class="embed-title" style="color: ${chro.couleur || 'var(--accent)'};">${chro.titre}</div>
      <div class="embed-desc">${chro.contenu}</div>
      ${chro.sous_description ? `<div style="font-size: 0.75rem; color: gray; margin-top: 10px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 5px;">${chro.sous_description}</div>` : ''}
      ${isAdmin ? `<div style="margin-top: 15px; text-align: right;"><button class="btn-action btn-supprimer" style="padding: 5px 15px; font-size: 0.75rem;" data-id="${chro.id}" onclick="supprimerElement(this, 'chroniques')">🗑️ Supprimer</button></div>` : ''}
    </div>
  `).join('');
}

// ==========================================
// --- SUPPRESSION UNIVERSELLE ---
// ==========================================
window.supprimerElement = async function(btn, table) {
  const id = btn.getAttribute('data-id');
  if (!id) return alert("Erreur: Impossible de trouver l'ID.");
  if (!confirm("⚠️ Es-tu sûr de vouloir supprimer ce message ? Il sera effacé de la base de données.")) return;

  btn.textContent = "Suppression...";
  btn.disabled = true;

  const { error } = await supabase.from(table).delete().eq('id', id);

  if (error) {
    alert("Erreur de suppression : " + error.message);
    btn.textContent = "🗑️ Supprimer";
    btn.disabled = false;
  } else {
    if (table === 'actualites') loadActualites();
    if (table === 'chroniques') loadChroniques();
  }
};

// ==========================================
// --- MES TICKETS (JOUEUR) ---
// ==========================================
document.getElementById('btn-my-tickets')?.addEventListener('click', () => {
  document.getElementById('player-tickets-modal').classList.add('active');
  loadPlayerTickets();
});

async function loadPlayerTickets() {
  const container = document.getElementById('player-tickets-list');
  if(!container) return;
  container.innerHTML = '<p style="color: gray; text-align: center;">Chargement...</p>';
  
  const { data: { user } } = await supabase.auth.getUser();
  const { data: tickets } = await supabase.from('tickets').select('*').eq('user_id', user.id).order('date_creation', { ascending: false });

  if (!tickets || tickets.length === 0) { container.innerHTML = '<p style="color: gray; text-align: center;">Tu n\'as aucun ticket.</p>'; return; }

  container.innerHTML = '';
  tickets.forEach(t => {
    container.innerHTML += `
      <div class="profile-card" style="margin-bottom: 10px; border-left: 3px solid var(--accent); cursor: pointer;" onclick="openTicketChat('${t.id}', false)">
        <h4 style="color: var(--accent); margin-bottom: 5px;">${t.sujet} <span style="font-size: 0.7rem; color: gray;">[${t.statut || 'Ouvert'}]</span></h4>
        <p style="font-size: 0.85rem; color: #cbd5e1;">${t.description.substring(0, 50)}...</p>
        <p style="color: var(--accent); font-size: 0.8rem; margin-top: 5px; font-weight: bold;">👉 Clique pour ouvrir la discussion</p>
      </div>
    `;
  });
}

// ==========================================
// --- CHAT TICKETS (TEMPS RÉEL) ---
// ==========================================
let realtimeSubscription = null;

function scrollToBottom() {
  const container = document.getElementById('chat-messages');
  if (container) {
    container.scrollTop = container.scrollHeight;
  }
}

window.openTicketChat = async function(ticketId, isAdmin) {
  currentChatTicketId = ticketId;
  currentChatIsAdmin = isAdmin;
  
  document.getElementById('ticket-chat-modal').classList.add('active');
  const messagesContainer = document.getElementById('chat-messages');
  messagesContainer.innerHTML = '<p style="color: gray; text-align: center;">Chargement...</p>';
  
  const { data: t, error } = await supabase.from('tickets').select('*').eq('id', ticketId).single();
  if (error) return;

  document.getElementById('chat-title').textContent = t.sujet;

  const { data: { user } } = await supabase.auth.getUser();
  currentChatUserName = user.user_metadata.full_name || "Joueur";

  const { data: messages } = await supabase.from('ticket_messages').select('*').eq('ticket_id', ticketId).order('created_at', { ascending: true });

  messagesContainer.innerHTML = '';
  
  messagesContainer.innerHTML += `
    <div class="chat-bubble player" style="align-self: flex-start; background: rgba(255,255,255,0.05); border-color: gray; margin-bottom: 20px;">
      <span class="chat-sender">Demande initiale</span>
      ${t.description}
    </div>
  `;

  if (messages && messages.length > 0) {
    messages.forEach(msg => {
      const isMe = msg.sender_id === user.id;
      const bubbleClass = isMe ? 'staff' : 'player';
      const align = isMe ? 'flex-end' : 'flex-start';
      messagesContainer.innerHTML += `
        <div class="chat-bubble ${bubbleClass}" style="align-self: ${align};">
          <span class="chat-sender">${msg.sender_name}</span>
          ${msg.message}
        </div>
      `;
    });
  }

  scrollToBottom();

  if (realtimeSubscription) {
    supabase.removeChannel(realtimeSubscription);
  }

  realtimeSubscription = supabase
    .channel('public:ticket_messages')
    .on('postgres_changes', { 
      event: 'INSERT', 
      schema: 'public', 
      table: 'ticket_messages',
      filter: `ticket_id=eq.${ticketId}` 
    }, (payload) => {
      const newMsg = payload.new;
      const isMe = newMsg.sender_id === user.id;
      const bubbleClass = isMe ? 'staff' : 'player';
      const align = isMe ? 'flex-end' : 'flex-start';
      
      const msgHtml = `
        <div class="chat-bubble ${bubbleClass}" style="align-self: ${align}; animation: fadeIn 0.3s ease;">
          <span class="chat-sender">${newMsg.sender_name}</span>
          ${newMsg.message}
        </div>
      `;
      messagesContainer.insertAdjacentHTML('beforeend', msgHtml);
      scrollToBottom();
    })
    .subscribe();
};

document.getElementById('ticket-chat-modal')?.addEventListener('click', (e) => {
  if (e.target.id === 'ticket-chat-modal' || e.target.closest('.btn-close-support')) {
    if (realtimeSubscription) {
      supabase.removeChannel(realtimeSubscription);
      realtimeSubscription = null;
    }
  }
});

document.getElementById('chat-send-btn')?.addEventListener('click', async () => {
  const input = document.getElementById('chat-input').value.trim();
  if (!input || !currentChatTicketId) return;

  document.getElementById('chat-input').value = ''; 

  const { data: { user } } = await supabase.auth.getUser();

  const { error } = await supabase.from('ticket_messages').insert({
    ticket_id: currentChatTicketId,
    sender_id: user.id,
    sender_name: currentChatUserName,
    message: input
  });
  
  if (error) { 
    alert("Erreur lors de l'envoi : " + error.message); 
    document.getElementById('chat-input').value = input; 
  } else {
    await supabase.from('tickets').update({ statut: 'Répondu' }).eq('id', currentChatTicketId);
    if (currentChatIsAdmin) loadAdminTickets(); else loadPlayerTickets();
  }
});

document.getElementById('chat-input')?.addEventListener('keypress', function (e) {
  if (e.key === 'Enter') document.getElementById('chat-send-btn').click();
});

// ==========================================
// --- RÉPUTATION ---
// ==========================================
let currentRepTargetUser = null;

window.openReputationModal = async function(userId) {
  currentRepTargetUser = userId;
  
  const { data: profile } = await supabase.from('profiles').select('reputation_points').eq('id', userId).single();
  const currentPts = profile ? profile.reputation_points : 0;

  const slider = document.getElementById('reputation-slider');
  const sliderVal = document.getElementById('rep-slider-value');
  const reasonInput = document.getElementById('reputation-reason');

  slider.value = currentPts;
  sliderVal.textContent = currentPts;
  reasonInput.value = '';

  slider.oninput = function() { sliderVal.textContent = this.value; };

  document.getElementById('reputation-modal').classList.add('active');
};

window.appliquerReputation = async function() {
  if (!currentRepTargetUser) return;

  const newPts = parseInt(document.getElementById('reputation-slider').value);
  const reason = document.getElementById('reputation-reason').value || 'Ajustement manuel du staff';

  const { data: profile } = await supabase.from('profiles').select('reputation_points').eq('id', currentRepTargetUser).single();
  const oldPts = profile ? profile.reputation_points : 0;
  const difference = newPts - oldPts;

  const { error } = await supabase.from('profiles').update({ reputation_points: newPts }).eq('id', currentRepTargetUser);
  if (error) return alert("Erreur : " + error.message);

  if (difference !== 0) {
    await supabase.from('reputation_history').insert({
      user_id: currentRepTargetUser, action: reason, points: difference
    });
  }

  alert(`Réputation mise à jour à ${newPts} pts !`);
  document.getElementById('reputation-modal').classList.remove('active');
  if (document.getElementById('admin-membres-list')) loadAdminMembres();
};

window.toggleHistory = async function() {
  const container = document.getElementById('reputation-history-list');
  
  if (container.style.display === 'block') { container.style.display = 'none'; return; }

  container.style.display = 'block';
  container.innerHTML = '<p style="color: gray; text-align: center;">Chargement...</p>';

  const { data: { user } } = await supabase.auth.getUser();
  const { data: history } = await supabase.from('reputation_history').select('*').eq('user_id', user.id).order('date_creation', { ascending: false }).limit(5);

  if (!history || history.length === 0) { container.innerHTML = '<p style="color: gray; text-align: center;">Aucun historique.</p>'; return; }

  container.innerHTML = '';
  history.forEach(item => {
    const color = item.points > 0 ? '#10b981' : '#ef4444';
    const signe = item.points > 0 ? '+' : '';
    container.innerHTML += `
      <div style="display: flex; justify-content: space-between; margin-bottom: 5px; padding-bottom: 5px; border-bottom: 1px solid rgba(255,255,255,0.05);">
        <span style="color: #cbd5e1;">${item.action}</span>
        <span style="color: ${color}; font-weight: bold;">${signe}${item.points}</span>
      </div>
    `;
  });
};

// ==========================================
// --- ASSEMBLÉE & GUERRE ---
// ==========================================
window.convoquerAssemblee = function() { document.getElementById('assemblee-modal').classList.add('active'); };

window.envoyerAssemblee = async function() {
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from('profiles').select('clan').eq('id', user.id).single();
  
  if (!profile || profile.clan === 'Aucun') return alert("Tu n'as pas de clan attribué.");
  const monClan = profile.clan;

  const motif = document.getElementById('assemblee-motif').value;
  const auteur = document.getElementById('assemblee-auteur').value || `Chef du ${monClan}`;
  const dateHeure = document.getElementById('assemblee-date').value;
  const desc = document.getElementById('assemblee-desc').value;
  const sous = document.getElementById('assemblee-sous').value;
  const couleur = document.getElementById('assemblee-couleur').value;

  if (!motif || !dateHeure || !desc) return alert("Remplis le motif, la date et la description.");

  const dateObj = new Date(dateHeure);
  const dateFormatee = dateObj.toLocaleDateString('fr-FR') + ' à ' + dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  const titre = `📢 Assemblée du ${monClan} : ${motif}`;
  const contenu = `Une assemblée a été convoquée le ${dateFormatee}.\n\n${desc}`;

  const { error } = await supabase.from('actualites').insert({
    titre, auteur, contenu, sous_description: sous, couleur, clan_cible: monClan
  });

  if (error) alert("Erreur : " + error.message);
  else {
    alert("L'assemblée a été envoyée aux membres de ton clan !");
    document.getElementById('assemblee-modal').classList.remove('active');
    loadActualites(); 
  }
};

window.declarerGuerre = function() { document.getElementById('guerre-modal').classList.add('active'); };

window.envoyerGuerre = async function() {
  const cible = document.getElementById('guerre-cible').value;
  const motif = document.getElementById('guerre-motif').value;
  const desc = document.getElementById('guerre-desc').value;

  if (!motif || !desc) return alert("Remplis le motif et la description.");

  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from('profiles').select('clan').eq('id', user.id).single();
  
  if (!profile || profile.clan === 'Aucun') return alert("Tu n'as pas de clan attribué.");

  const sujet = `⚔️ Demande de Guerre : ${profile.clan} vs ${cible}`;
  const description = `Le clan ${profile.clan} souhaite déclarer la guerre au ${cible}.\n\nMotif : ${motif}\n\nDescription : ${desc}`;

  const { error } = await supabase.from('tickets').insert({
    user_id: user.id, type_ticket: 'guerre', sujet, description
  });

  if (error) alert("Erreur : " + error.message);
  else { alert("Ta demande de guerre a été envoyée au Staff !"); document.getElementById('guerre-modal').classList.remove('active'); }
};

// ==========================================
// --- NOTIFICATIONS PUSH ---
// ==========================================
window.demanderNotifications = async function() {
  if (!("Notification" in window)) return alert("Ton navigateur ne supporte pas les notifications.");
  const permission = await Notification.requestPermission();
  if (permission === "granted") alert("Super ! Tu recevras désormais les notifications du RP.");
  else if (permission === "denied") alert("Tu as refusé les notifications. Tu peux changer d'avis dans les paramètres de ton navigateur.");
};

// ==========================================
// --- ACCÈS PAR CODE (JOUEUR) ---
// ==========================================
document.getElementById('btn-access-code')?.addEventListener('click', () => {
  document.getElementById('access-code-modal').classList.add('active');
});

document.getElementById('btn-submit-access')?.addEventListener('click', async () => {
  const pseudo = document.getElementById('access-pseudo').value.trim();
  const code = document.getElementById('access-code').value.trim().toUpperCase();

  if (!pseudo || !code) return alert("Remplis ton pseudo et ton code.");

  const { data: codeData, error } = await supabase
    .from('access_codes').select('*').eq('code', code).ilike('discord_pseudo', pseudo).maybeSingle();

  if (error || !codeData) {
    const { data: checkCode } = await supabase.from('access_codes').select('discord_pseudo, status').eq('code', code).maybeSingle();
    if (checkCode) return alert(`❌ Le code existe, mais il est associé au pseudo "${checkCode.discord_pseudo}" (Statut: ${checkCode.status}). Vérifie l'orthographe !`);
    else return alert("❌ Ce code n'existe pas du tout dans la base de données. As-tu bien cliqué sur 'Générer' ?");
  }

  if (codeData.status === 'En attente') {
    alert("⏳ Ta demande est enregistrée ! Mais le Staff doit d'abord la valider dans le Panel Dev. Réessaie après validation.");
    document.getElementById('access-code-modal').classList.remove('active');
  } 
  else if (codeData.status === 'Utilisé') { alert("⚠️ Ce code a déjà été utilisé pour se connecter."); }
  else if (codeData.status === 'Validé') {
    const safePseudo = codeData.discord_pseudo.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    const emailFictif = safePseudo + "@lgdc-rp.vercel.app";
    
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email: emailFictif, password: code });

    if (authError) {
      alert("Erreur de connexion du compte fantôme : " + authError.message);
      console.error(authError);
    } else {
      await supabase.from('access_codes').update({ status: 'Utilisé' }).eq('id', codeData.id);
      document.getElementById('access-code-modal').classList.remove('active');
      showApp(); 
    }
  }
});

// ==========================================
// --- PANEL DEV : CODES ---
// ==========================================
window.genererCodeAcces = async function() {
  const pseudo = document.getElementById('dev-gen-pseudo').value.trim();
  if (!pseudo) return alert("Entre un pseudo Discord.");

  const safePseudo = pseudo.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  if (safePseudo.length < 2) return alert("Le pseudo doit contenir au moins 2 lettres ou chiffres.");

  const code = "LGDC-" + Math.random().toString(36).substring(2, 6).toUpperCase();
  const emailFictif = safePseudo + "@lgdc-rp.vercel.app"; 

  try {
    const response = await fetch("https://lrkiivqbnkkduxfcrbjn.supabase.co/functions/v1/smart-action", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_ANON_KEY}` },
      body: JSON.stringify({ email: emailFictif, password: code })
    });

    const data = await response.json();

    if (!response.ok && !data.error?.includes("already been registered") && !data.error?.includes("already exists")) {
      return alert("Erreur création compte : " + (data.error || "Erreur inconnue"));
    }
  } catch (err) { return alert("Erreur réseau : " + err.message); }

  const { error } = await supabase.from('access_codes').insert({ code, discord_pseudo: pseudo, status: 'En attente' });

  if (error) { alert("Erreur base de données : " + error.message); } 
  else {
    document.getElementById('gen-pseudo-display').textContent = pseudo;
    document.getElementById('gen-code-display').textContent = code;
    document.getElementById('code-generated-modal').classList.add('active');
    document.getElementById('dev-gen-pseudo').value = '';
    loadAdminCodes();
  }
};

async function loadAdminCodes() {
  const container = document.getElementById('admin-dev-codes-list');
  if(!container) return;
  
  const { data: codes, error } = await supabase.from('access_codes').select('*').order('created_at', { ascending: false });
  
  if (error || !codes || codes.length === 0) { container.innerHTML = '<p style="color: gray;">Aucun code pour le moment.</p>'; return; }

  container.innerHTML = '';
  codes.forEach(c => {
    let color = c.status === 'Validé' ? '#10b981' : (c.status === 'Utilisé' ? 'gray' : '#fbbf24');
    container.innerHTML += `
      <div class="profile-card" style="margin-bottom: 10px; border-left: 3px solid ${color};">
        <p style="font-size: 0.85rem; color: #cbd5e1;"><strong>Pseudo :</strong> ${c.discord_pseudo}</p>
        <p style="font-size: 0.85rem; color: #cbd5e1;"><strong>Code :</strong> <span style="color: var(--accent); font-weight: bold;">${c.code}</span></p>
        <p style="font-size: 0.85rem; color: ${color};"><strong>Statut :</strong> ${c.status}</p>
        <div style="display: flex; gap: 10px; margin-top: 10px;">
          ${c.status === 'En attente' ? `<button class="btn-action" style="background: rgba(16, 185, 129, 0.2); color: #10b981;" onclick="validerCode('${c.id}')">✅ Valider</button>` : ''}
          <button class="btn-action" style="background: rgba(239, 68, 68, 0.2); color: #ef4444;" onclick="supprimerCode('${c.id}')">🗑️ Supprimer</button>
        </div>
      </div>
    `;
  });
}

window.validerCode = async function(id) {
  const { error } = await supabase.from('access_codes').update({ status: 'Validé' }).eq('id', id);
  if (error) alert("Erreur : " + error.message);
  else loadAdminCodes();
};

window.supprimerCode = async function(id) {
  if(!confirm("Supprimer ce code ?")) return;
  const { error } = await supabase.from('access_codes').delete().eq('id', id);
  if (error) alert("Erreur : " + error.message);
  else loadAdminCodes();
};

document.getElementById('btn-copy-code')?.addEventListener('click', async () => {
  const codeText = document.getElementById('gen-code-display').textContent;
  const btn = document.getElementById('btn-copy-code');

  try {
    await navigator.clipboard.writeText(codeText);
    btn.textContent = "✅ Copié !";
    btn.style.background = "#10b981"; 
    setTimeout(() => {
      btn.textContent = "📋 Copier le code";
      btn.style.background = "#10b981"; 
    }, 2000);
  } catch (err) { alert("Impossible de copier. Ton navigateur bloque peut-être le presse-papiers."); }
});

// ==========================================
// --- DEV : STATS & MEMBRES ---
// ==========================================
async function loadDevStats() {
  const { count: usersCount } = await supabase.from('profiles').select('*', { count: 'exact', head: true });
  const el1 = document.getElementById('stat-users'); if (el1) el1.textContent = usersCount || 0;

  const { count: fichesCount } = await supabase.from('fiches_oc').select('*', { count: 'exact', head: true }).eq('statut', 'Validée');
  const el2 = document.getElementById('stat-fiches'); if (el2) el2.textContent = fichesCount || 0;

  const { count: ticketsCount } = await supabase.from('tickets').select('*', { count: 'exact', head: true }).eq('statut', 'Ouvert');
  const el3 = document.getElementById('stat-tickets'); if (el3) el3.textContent = ticketsCount || 0;

  const { count: codesCount } = await supabase.from('access_codes').select('*', { count: 'exact', head: true }).eq('status', 'En attente');
  const el4 = document.getElementById('stat-codes'); if (el4) el4.textContent = codesCount || 0;
}

async function loadDevMembres() {
  const container = document.getElementById('dev-membres-list');
  if(!container) return;
  container.innerHTML = '<p style="color: gray;">Chargement...</p>';
  
  const { data: profils } = await supabase.from('profiles').select('*');
  if (!profils || profils.length === 0) { container.innerHTML = '<p style="color: gray;">Aucun membre.</p>'; return; }
  
  container.innerHTML = '';
  profils.forEach(profil => {
    container.innerHTML += `
      <div class="profile-card" style="margin-bottom: 10px; border-left: 2px solid #8b5cf6;">
        <p style="font-size: 0.8rem; color: gray; margin-bottom: 5px;">ID: ${profil.id.substring(0, 8)}... | Pseudo: <strong style="color: #fff;">${profil.discord_pseudo || 'Non renseigné'}</strong></p>
        <div style="display: flex; gap: 10px; margin-bottom: 10px; flex-wrap: wrap;">
          <p style="margin: 0; font-size: 0.85rem;"><strong>Rôle APP :</strong> <span style="color: #8b5cf6;">${profil.role_app || 'JOUEUR'}</span></p>
          <p style="margin: 0; font-size: 0.85rem;"><strong>Rôle RP :</strong> ${profil.role_rp || 'Aucun'}</p>
          <p style="margin: 0; font-size: 0.85rem;"><strong>Clan :</strong> ${profil.clan || 'Aucun'}</p>
        </div>
        <div style="display: flex; gap: 5px; flex-wrap: wrap;">
          <button class="btn-action btn-modifier" onclick="changerRoleApp('${profil.id}')" style="color: #8b5cf6;">Modif APP</button>
          <button class="btn-action btn-modifier" onclick="changerRoleRP('${profil.id}')">Modif RP</button>
          <button class="btn-action btn-modifier" onclick="changerClan('${profil.id}')">Modif Clan</button>
        </div>
      </div>
    `;
  });
}

document.querySelectorAll('[data-dev-target]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('[data-dev-target]').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    document.querySelectorAll('#screen-dev .view').forEach(v => v.classList.remove('active'));
    
    const target = e.currentTarget.getAttribute('data-dev-target');
    document.getElementById(`dev-view-${target}`).classList.add('active');

    if (target === 'stats') loadDevStats();
    if (target === 'membres') loadDevMembres();
    if (target === 'accueil') loadAdminCodes();
    if (target === 'arbre') loadArbreDev();
  });
});

// ============================================================
// ============================================================
// --- ARBRE GÉNÉALOGIQUE (ÉDITEUR DEV + VUE JOUEUR) ---
// ============================================================
// ⚠️ IMPORTANT : Plus de Number() sur les IDs (UUID-safe).
// ============================================================

// --- CÔTÉ DEV : LISTE DES PERSONNAGES ---
async function loadArbreDev() {
  document.getElementById('arbre-editeur').style.display = 'none';
  document.getElementById('arbre-liste-persos').style.display = 'flex';
  
  const container = document.getElementById('arbre-persos-container');
  container.innerHTML = '<p style="color: gray; text-align: center;">Chargement...</p>';

  const { data: fiches } = await supabase.from('fiches_oc').select('id, nom, image_url').eq('statut', 'Validée');
  allFichesValidees = fiches || [];

  if (allFichesValidees.length === 0) {
    container.innerHTML = '<p style="color: red; text-align: center;">Aucun personnage validé trouvé dans la base de données.</p>';
    return;
  }

  const { data: arbres } = await supabase.from('arbres').select('*');
  const arbresMap = {};
  (arbres || []).forEach(a => arbresMap[a.personnage_principal_id] = a);

  container.innerHTML = '';
  allFichesValidees.forEach(fiche => {
    const aUnArbre = arbresMap[fiche.id];
    const statutArbre = aUnArbre?.statut;
    let img = "https://cdn.discordapp.com/embed/avatars/0.png";
    if (fiche.image_url && fiche.image_url.trim() !== '') img = fiche.image_url.split(',')[0].trim();

    let badge = '';
    if (aUnArbre) {
      badge = statutArbre === 'publie' ? '✅ Publié' : '📝 Brouillon';
    }

    const row = document.createElement('div');
    row.style.cssText = "display: flex; justify-content: space-between; align-items: center; padding: 10px; border-bottom: 1px solid rgba(255,255,255,0.1);";
    row.innerHTML = `
      <div style="display: flex; align-items: center; gap: 15px;">
        <div style="width: 40px; height: 40px; border-radius: 50%; background-image: url('${img}'); background-size: cover; background-position: center; border: 1px solid #8b5cf6;"></div>
        <span style="font-family: var(--font-title); color: #fff; font-size: 1.1rem;">${fiche.nom}</span>
        <span style="font-size: 0.75rem; color: #8b5cf6;">${badge}</span>
      </div>
      <button type="button" onclick="ouvrirEditeurArbre('${fiche.id}')" style="background: #8b5cf6; color: white; border: none; padding: 8px 15px; border-radius: 8px; cursor: pointer;">Ouvrir l'arbre</button>
    `;
    container.appendChild(row);
  });
}

// --- CÔTÉ DEV : OUVRIR L'ÉDITEUR ---
window.ouvrirEditeurArbre = async function(ficheId) {
  currentPersoPrincipalId = ficheId;
  const fiche = allFichesValidees.find(f => String(f.id) === String(ficheId));
  if (!fiche) return alert("Erreur : Personnage introuvable.");

  let { data: arbreExistant } = await supabase.from('arbres').select('*').eq('personnage_principal_id', ficheId).maybeSingle();

  if (!arbreExistant) {
    const { data: nouvelArbre, error } = await supabase.from('arbres').insert({
      nom: "Arbre de " + fiche.nom,
      personnage_principal_id: ficheId,
      statut: 'brouillon'
    }).select().single();
    
    if (error) return alert("Erreur lors de la création de l'arbre : " + error.message);
    currentArbreId = nouvelArbre.id;
    
    await supabase.from('positions_arbres').insert({ arbre_id: currentArbreId, fiche_id: ficheId, x: 1500, y: 1500 });
  } else {
    currentArbreId = arbreExistant.id;
  }

  document.getElementById('arbre-liste-persos').style.display = 'none';
  document.getElementById('arbre-editeur').style.display = 'flex';
  document.getElementById('arbre-titre-editeur').textContent = "Éditeur : " + fiche.nom;
  document.getElementById('arbre-nom-perso').textContent = "Perso principal : " + fiche.nom;

  const select = document.getElementById('arbre-select-perso');
  select.innerHTML = '<option value="">-- Ajouter un perso --</option>';
  allFichesValidees.forEach(f => {
    if (String(f.id) !== String(ficheId)) select.innerHTML += `<option value="${f.id}">${f.nom}</option>`;
  });

  const board = document.getElementById('arbre-board');
  const viewport = document.getElementById('arbre-viewport');
  
  // Détruit l'ancien panzoom si on change d'arbre
  if (panzoomArbre) {
    panzoomArbre.destroy();
    panzoomArbre = null;
  }
  
  panzoomArbre = Panzoom(board, { maxScale: 3, minScale: 0.1, startScale: 0.5, cursor: 'grab' });
  viewport.addEventListener('wheel', (e) => {
    if (outilActuel === 'deplacer') panzoomArbre.zoomWithWheel(e);
  });

  setTool('deplacer');
  chargerArbreSelectionne();
};

window.fermerEditeurArbre = function() {
  document.getElementById('arbre-editeur').style.display = 'none';
  document.getElementById('arbre-liste-persos').style.display = 'flex';
  if (panzoomArbre) { panzoomArbre.destroy(); panzoomArbre = null; }
  loadArbreDev();
};

// --- CÔTÉ DEV : OUTILS ---
window.setTool = function(tool) {
  outilActuel = tool;
  premierPersoLien = null;
  
  document.getElementById('tool-deplacer').style.background = tool === 'deplacer' ? '#8b5cf6' : 'transparent';
  document.getElementById('tool-deplacer').style.color = tool === 'deplacer' ? 'white' : '#ccc';
  document.getElementById('tool-lien').style.background = tool === 'lien' ? '#60a5fa' : 'transparent';
  document.getElementById('tool-lien').style.color = tool === 'lien' ? 'white' : '#ccc';
  document.getElementById('tool-supprimer').style.background = tool === 'supprimer' ? '#ef4444' : 'transparent';
  document.getElementById('tool-supprimer').style.color = tool === 'supprimer' ? 'white' : '#ef4444';

  document.getElementById('arbre-viewport').style.cursor = tool === 'deplacer' ? 'grab' : 'crosshair';
  
  // Reset des bordures vertes si on change d'outil
  document.querySelectorAll('.arbre-node').forEach(n => n.style.borderColor = '#8b5cf6');
};

// --- CÔTÉ DEV : CHARGER L'ARBRE ---
async function chargerArbreSelectionne() {
  if (!currentArbreId) return;
  const { data: positions } = await supabase.from('positions_arbres').select('*').eq('arbre_id', currentArbreId);
  const { data: liens } = await supabase.from('relations_arbres').select('*').eq('arbre_id', currentArbreId);

  nodesArbreData = {};
  (positions || []).forEach(pos => {
    const fiche = allFichesValidees.find(f => String(f.id) === String(pos.fiche_id));
    if (fiche) nodesArbreData[fiche.id] = { ...fiche, x: pos.x, y: pos.y };
  });

  liensArbreData = liens || [];
  renderArbreBoard();
}

// --- CÔTÉ DEV : RENDU ---
function renderArbreBoard() {
  const board = document.getElementById('arbre-board');
  const svg = document.getElementById('arbre-svg');
  board.querySelectorAll('.arbre-node').forEach(n => n.remove());
  svg.innerHTML = '';

  // Calcul du centre de chaque nœud (car CSS translate(-50%,-50%) centre sur x,y)
  const NODE_SIZE = 80;

  liensArbreData.forEach(lien => {
    const n1 = nodesArbreData[lien.personnage_1_id];
    const n2 = nodesArbreData[lien.personnage_2_id];
    if (!n1 || !n2) return;
    let color = lien.type_relation === 'parent' ? '#fbbf24' : lien.type_relation === 'fratrie' ? '#60a5fa' : '#ef4444';
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    // Coordonnées CENTRE des nœuds
    line.setAttribute('x1', n1.x); line.setAttribute('y1', n1.y);
    line.setAttribute('x2', n2.x); line.setAttribute('y2', n2.y);
    line.setAttribute('stroke', color); line.setAttribute('stroke-width', '6');
    svg.appendChild(line);
  });

  Object.values(nodesArbreData).forEach(node => {
    let img = "https://cdn.discordapp.com/embed/avatars/0.png";
    if (node.image_url && node.image_url.trim() !== '') img = node.image_url.split(',')[0].trim();

    const div = document.createElement('div');
    div.className = 'arbre-node';
    div.id = `node-${node.id}`;
    div.style.cssText = `position: absolute; width: ${NODE_SIZE}px; height: ${NODE_SIZE}px; border-radius: 50%; background-image: url('${img}'); background-size: cover; background-position: center; border: 4px solid #8b5cf6; left: ${node.x}px; top: ${node.y}px; cursor: pointer; box-shadow: 0 4px 10px rgba(0,0,0,0.5);`;
    div.innerHTML = `<span style="position: absolute; bottom: -25px; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,0.8); color: white; padding: 3px 10px; border-radius: 10px; font-size: 0.7rem; white-space: nowrap;">${node.nom}</span>`;
    
    div.onpointerdown = (e) => {
      if (outilActuel === 'deplacer') startDrag(e, div, node.id);
    };
    div.onclick = (e) => {
      e.stopPropagation();
      if (outilActuel === 'lien') creerLien(node.id);
      if (outilActuel === 'supprimer') supprimerPersoArbre(node.id);
    };

    board.appendChild(div);
  });
}

// --- CÔTÉ DEV : DRAG ---
let isDragging = false;
function startDrag(e, elmnt, ficheId) {
  isDragging = true;
  let startX = e.clientX; let startY = e.clientY;
  let startLeft = parseInt(elmnt.style.left); let startTop = parseInt(elmnt.style.top);
  const scale = panzoomArbre ? panzoomArbre.getScale() : 1;

  function onMove(ev) {
    if (!isDragging) return;
    const dx = (ev.clientX - startX) / scale;
    const dy = (ev.clientY - startY) / scale;
    elmnt.style.left = (startLeft + dx) + 'px';
    elmnt.style.top = (startTop + dy) + 'px';
    nodesArbreData[ficheId].x = startLeft + dx;
    nodesArbreData[ficheId].y = startTop + dy;
    
    // Redessine les lignes (centrées)
    const svg = document.getElementById('arbre-svg');
    svg.innerHTML = '';
    liensArbreData.forEach(lien => {
      const n1 = nodesArbreData[lien.personnage_1_id]; const n2 = nodesArbreData[lien.personnage_2_id];
      if (!n1 || !n2) return;
      let color = lien.type_relation === 'parent' ? '#fbbf24' : lien.type_relation === 'fratrie' ? '#60a5fa' : '#ef4444';
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', n1.x); line.setAttribute('y1', n1.y);
      line.setAttribute('x2', n2.x); line.setAttribute('y2', n2.y);
      line.setAttribute('stroke', color); line.setAttribute('stroke-width', '6'); svg.appendChild(line);
    });
  }

  function onUp() {
    isDragging = false;
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    supabase.from('positions_arbres').update({ x: nodesArbreData[ficheId].x, y: nodesArbreData[ficheId].y }).eq('fiche_id', ficheId).eq('arbre_id', currentArbreId).then();
  }

  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
}

// --- CÔTÉ DEV : CRÉER UN LIEN (utilise #arbre-type-lien) ---
async function creerLien(ficheId) {
  const nodeEl = document.getElementById(`node-${ficheId}`);
  
  if (!premierPersoLien) {
    premierPersoLien = ficheId;
    nodeEl.style.borderColor = '#10b981';
    return;
  }
  if (String(premierPersoLien) === String(ficheId)) {
    nodeEl.style.borderColor = '#8b5cf6';
    premierPersoLien = null;
    return;
  }

  // Type lu depuis le <select>
  const typeSelect = document.getElementById('arbre-type-lien');
  const type = typeSelect ? typeSelect.value : 'parent';

  const { error } = await supabase.from('relations_arbres').insert({
    arbre_id: currentArbreId,
    personnage_1_id: premierPersoLien,
    personnage_2_id: ficheId,
    type_relation: type
  });

  if (error) {
    alert("Erreur lors de la création du lien : " + error.message);
    console.error(error);
  } else {
    premierPersoLien = null;
    chargerArbreSelectionne();
  }
}

// --- CÔTÉ DEV : AJOUTER UN NŒUD ---
window.ajouterNoeudArbre = async function() {
  const select = document.getElementById('arbre-select-perso');
  const ficheId = select.value;
  if (!ficheId) return;

  // Vérifie que le perso n'est pas déjà dans l'arbre
  const { data: existing } = await supabase.from('positions_arbres')
    .select('*').eq('arbre_id', currentArbreId).eq('fiche_id', ficheId).maybeSingle();
  
  if (existing) {
    alert("Ce personnage est déjà dans l'arbre !");
    return;
  }
  
  const x = 1400 + (Math.random() * 400);
  const y = 1400 + (Math.random() * 400);

  const { error } = await supabase.from('positions_arbres').insert({ arbre_id: currentArbreId, fiche_id: ficheId, x, y });
  
  if (error) { alert("Erreur : " + error.message); return; }
  
  select.value = '';
  setTool('deplacer');
  chargerArbreSelectionne();
};

// --- CÔTÉ DEV : SUPPRIMER UN NŒUD ---
window.supprimerPersoArbre = async function(ficheId) {
  if (String(ficheId) === String(currentPersoPrincipalId)) return alert("Impossible de supprimer le perso principal.");
  if (!confirm("Supprimer ce personnage de l'arbre ?")) return;

  await supabase.from('positions_arbres').delete().eq('fiche_id', ficheId).eq('arbre_id', currentArbreId);
  await supabase.from('relations_arbres').delete()
    .eq('arbre_id', currentArbreId)
    .or(`personnage_1_id.eq.${ficheId},personnage_2_id.eq.${ficheId}`);
  
  chargerArbreSelectionne();
};

// --- CÔTÉ DEV : PUBLIER ---
window.publierArbre = async function() {
  if (!currentArbreId) return;
  if (!confirm("Publier cet arbre ? Il deviendra visible par les joueurs.")) return;
  const { error } = await supabase.from('arbres').update({ statut: 'publie' }).eq('id', currentArbreId);
  if (error) alert("Erreur : " + error.message);
  else {
    alert("✅ Arbre publié !");
    fermerEditeurArbre();
  }
};

// ============================================================
// --- CÔTÉ JOUEUR : VUE DE L'ARBRE (Vis.js) ---
// ============================================================
async function loadArbreJoueur() {
  const select = document.getElementById('player-arbre-select');
  const networkContainer = document.getElementById('player-arbre-network');
  const videMsg = document.getElementById('player-arbre-vide-msg');

  if (!select || !networkContainer) return;

  // Charge tous les arbres publiés
  const { data: arbresPublies, error } = await supabase
    .from('arbres')
    .select('*')
    .eq('statut', 'publie');

  if (error || !arbresPublies || arbresPublies.length === 0) {
    select.innerHTML = '<option value="">Aucun arbre publié</option>';
    if (videMsg) videMsg.style.display = 'block';
    networkContainer.style.display = 'none';
    return;
  }

  // Récupère les infos des personnages principaux
  const fichesIds = arbresPublies.map(a => a.personnage_principal_id);
  const { data: fichesPrincipales } = await supabase
    .from('fiches_oc')
    .select('id, nom')
    .in('id', fichesIds);

  const fichesMap = {};
  (fichesPrincipales || []).forEach(f => fichesMap[f.id] = f);

  // Remplit le select
  select.innerHTML = '<option value="">Choisir un arbre...</option>';
  arbresPublies.forEach(arbre => {
    const fiche = fichesMap[arbre.personnage_principal_id];
    if (fiche) {
      select.innerHTML += `<option value="${arbre.id}">${fiche.nom}</option>`;
    }
  });

  if (videMsg) videMsg.style.display = 'none';
  networkContainer.style.display = 'block';

  // Réinitialise le réseau
  if (playerArbreNetwork) {
    playerArbreNetwork.destroy();
    playerArbreNetwork = null;
  }

  // Listener (on retire avant pour éviter les doublons)
  select.onchange = () => {
    if (select.value) renderArbreJoueur(select.value);
    else if (playerArbreNetwork) { playerArbreNetwork.destroy(); playerArbreNetwork = null; }
  };

  // Charge le premier par défaut
  if (arbresPublies.length > 0) {
    select.value = arbresPublies[0].id;
    renderArbreJoueur(arbresPublies[0].id);
  }
}

async function renderArbreJoueur(arbreId) {
  const networkContainer = document.getElementById('player-arbre-network');
  if (!networkContainer) return;

  if (typeof vis === 'undefined') {
    networkContainer.innerHTML = '<p style="color: red; text-align: center;">Erreur : Vis.js n\'a pas chargé.</p>';
    return;
  }

  const { data: positions } = await supabase.from('positions_arbres').select('*').eq('arbre_id', arbreId);
  const { data: liens } = await supabase.from('relations_arbres').select('*').eq('arbre_id', arbreId);

  if (!positions || positions.length === 0) {
    networkContainer.innerHTML = '<p style="color: gray; text-align: center;">Cet arbre est vide.</p>';
    return;
  }

  // Charge les fiches
  const fichesIds = positions.map(p => p.fiche_id);
  const { data: fiches } = await supabase.from('fiches_oc').select('id, nom, clan, image_url').in('id', fichesIds);
  const fichesMap = {};
  (fiches || []).forEach(f => fichesMap[f.id] = f);

  // Convertit en nœuds Vis.js
  const visNodes = positions.map(p => {
    const fiche = fichesMap[p.fiche_id];
    if (!fiche) return null;
    let img = "https://cdn.discordapp.com/embed/avatars/0.png";
    if (fiche.image_url && fiche.image_url.trim() !== '') img = fiche.image_url.split(',')[0].trim();
    return {
      id: fiche.id,
      label: fiche.nom,
      shape: 'circularImage',
      image: img,
      size: 35,
      font: { color: '#fff', face: 'Montserrat', size: 14, strokeWidth: 3, strokeColor: '#000' },
      borderWidth: 3,
      color: { border: '#8b5cf6' }
    };
  }).filter(Boolean);

  // Convertit en edges Vis.js
  const visEdges = (liens || []).map(l => {
    let color = l.type_relation === 'parent' ? '#fbbf24' : l.type_relation === 'fratrie' ? '#60a5fa' : '#ef4444';
    return {
      from: l.personnage_1_id,
      to: l.personnage_2_id,
      color: { color },
      width: 3,
      smooth: { type: 'continuous' }
    };
  });

  const data = { nodes: visNodes, edges: visEdges };
  const options = {
    nodes: { chosen: false },
    edges: { chosen: false },
    physics: {
      enabled: true,
      barnesHut: {
        gravitationalConstant: -8000,
        centralGravity: 0.3,
        springLength: 200,
        springConstant: 0.04,
        damping: 0.09
      },
      stabilization: { iterations: 200 }
    },
    interaction: {
      dragNodes: true,
      dragView: true,
      zoomView: true,
      navigationButtons: true,
      keyboard: false
    },
    layout: { improvedLayout: true }
  };

  // Détruit l'ancien réseau
  if (playerArbreNetwork) {
    playerArbreNetwork.destroy();
    playerArbreNetwork = null;
  }

  playerArbreNetwork = new vis.Network(networkContainer, data, options);
}

// ==========================================
// --- CALENDRIER : CONFIG ÉVÉNEMENTS ---
// ==========================================
const eventConfigs = {
  'assemblee_clan': { title: "📢 Assemblée de Clan", fields: [
    { id: 'titre', label: 'Motif de l\'assemblée', type: 'text', required: true },
    { id: 'date', label: 'Date et Heure', type: 'datetime-local', required: true },
    { id: 'clan', label: 'Clan concerné', type: 'select', options: ['Clan de la Forêt', 'Clan de la Pluie', 'Clan du Zénith', 'Clan de la Brume'], required: true },
    { id: 'lieu', label: 'Lieu', type: 'text', placeholder: 'Ex: Camp principal' },
    { id: 'desc', label: 'Description', type: 'textarea', required: true }
  ]},
  'grande_assemblee': { title: "🌙 Grande Assemblée", fields: [
    { id: 'titre', label: 'Motif', type: 'text', required: true },
    { id: 'date', label: 'Date et Heure', type: 'datetime-local', required: true },
    { id: 'desc', label: 'Description', type: 'textarea', required: true }
  ]},
  'patrouille': { title: "👣 Patrouille", fields: [
    { id: 'titre', label: 'Type de patrouille', type: 'text', required: true },
    { id: 'date', label: 'Date et Heure', type: 'datetime-local', required: true },
    { id: 'clan', label: 'Clan concerné', type: 'select', options: ['Clan de la Forêt', 'Clan de la Pluie', 'Clan du Zénith', 'Clan de la Brume'], required: true },
    { id: 'lieu', label: 'Zone à patrouiller', type: 'text', required: true },
    { id: 'desc', label: 'Détails', type: 'textarea' }
  ]},
  'ceremonie': { title: "🎖️ Cérémonie", fields: [
    { id: 'titre', label: 'Type de cérémonie', type: 'text', placeholder: 'Ex: Promotion d\'apprenti', required: true },
    { id: 'date', label: 'Date et Heure', type: 'datetime-local', required: true },
    { id: 'clan', label: 'Clan concerné', type: 'select', options: ['Clan de la Forêt', 'Clan de la Pluie', 'Clan du Zénith', 'Clan de la Brume'], required: true },
    { id: 'desc', label: 'Détails', type: 'textarea', required: true }
  ]},
  'nuit_lune': { title: "🔮 Nuit de la Lune", fields: [
    { id: 'titre', label: 'Nom de l\'événement', type: 'text', required: true },
    { id: 'date', label: 'Date et Heure', type: 'datetime-local', required: true },
    { id: 'desc', label: 'Description', type: 'textarea', required: true }
  ]},
  'rituel': { title: "🌿 Rituel du Guérisseur", fields: [
    { id: 'titre', label: 'Type de rituel', type: 'text', required: true },
    { id: 'date', label: 'Date et Heure', type: 'datetime-local', required: true },
    { id: 'clan', label: 'Clan concerné', type: 'select', options: ['Clan de la Forêt', 'Clan de la Pluie', 'Clan du Zénith', 'Clan de la Brume'], required: true },
    { id: 'desc', label: 'Description', type: 'textarea' }
  ]},
  'tournoi': { title: "⚔️ Tournoi Amical", fields: [
    { id: 'titre', label: 'Nom du tournoi', type: 'text', required: true },
    { id: 'date', label: 'Date et Heure', type: 'datetime-local', required: true },
    { id: 'lieu', label: 'Lieu', type: 'text', required: true },
    { id: 'desc', label: 'Règles / Description', type: 'textarea', required: true }
  ]},
  'maintenance': { title: "🛠️ Maintenance", fields: [
    { id: 'titre', label: 'Sujet', type: 'text', required: true },
    { id: 'date', label: 'Date et Heure', type: 'datetime-local', required: true },
    { id: 'desc', label: 'Détails de la maintenance', type: 'textarea', required: true }
  ]},
  'reunion_staff': { title: "📋 Réunion Staff", fields: [
    { id: 'titre', label: 'Sujet de la réunion', type: 'text', required: true },
    { id: 'date', label: 'Date et Heure', type: 'datetime-local', required: true },
    { id: 'desc', label: 'Points à aborder', type: 'textarea', required: true }
  ]}
};

let currentEventType = null;

window.openEventForm = function(type) {
  currentEventType = type;
  const config = eventConfigs[type];
  if(!config) return;

  document.getElementById('event-modal-title').textContent = config.title;
  const container = document.getElementById('event-form-fields');
  container.innerHTML = '';

  config.fields.forEach(field => {
    let inputHtml = '';
    if (field.type === 'text' || field.type === 'datetime-local') {
      inputHtml = `<input type="${field.type}" id="ev-${field.id}" placeholder="${field.placeholder || ''}" ${field.required ? 'required' : ''} style="width: 100%; padding: 10px; border-radius: 8px; background: rgba(0,0,0,0.5); color: #fff; border: 1px solid rgba(255,255,255,0.1);">`;
    } else if (field.type === 'textarea') {
      inputHtml = `<textarea id="ev-${field.id}" rows="3" ${field.required ? 'required' : ''} style="width: 100%; padding: 10px; border-radius: 8px; background: rgba(0,0,0,0.5); color: #fff; border: 1px solid rgba(255,255,255,0.1);"></textarea>`;
    } else if (field.type === 'select') {
      const options = field.options.map(opt => `<option value="${opt}">${opt}</option>`).join('');
      inputHtml = `<select id="ev-${field.id}" style="width: 100%; padding: 10px; border-radius: 8px; background: rgba(0,0,0,0.5); color: #fff; border: 1px solid rgba(255,255,255,0.1);">${options}</select>`;
    }
    container.innerHTML += `<div class="form-group"><label>${field.label}</label>${inputHtml}</div>`;
  });

  document.getElementById('event-modal').classList.add('active');
};

function attachEventSubmitListener() {
  const btn = document.getElementById('btn-submit-event');
  if (!btn) {
    setTimeout(attachEventSubmitListener, 100);
    return;
  }
  if (btn.dataset.listenerAttached === '1') return;
  btn.dataset.listenerAttached = '1';
  btn.type = 'button';

  btn.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (isSubmittingEvent) return;
    if (!currentEventType) return alert("Type d'événement inconnu.");

    const titre = document.getElementById('ev-titre')?.value?.trim() || "";
    const date = document.getElementById('ev-date')?.value;
    const desc = document.getElementById('ev-desc')?.value || "";
    const clan = document.getElementById('ev-clan')?.value || "Tous les clans";
    const lieu = document.getElementById('ev-lieu')?.value || "";

    if (!titre) return alert("Remplis au moins le titre.");
    if (!date) return alert("Remplis la date et l'heure.");

    isSubmittingEvent = true;
    btn.disabled = true;
    const oldText = btn.textContent;
    btn.textContent = "Création...";

    try {
      const { error } = await supabase.from('evenements').insert({
        type_evenement: currentEventType,
        titre: titre,
        date_evenement: new Date(date).toISOString(),
        description: desc,
        clan_cible: clan,
        details: { lieu },
        statut: 'Validé'
      });

      if (error) {
        alert("Erreur : " + error.message);
        return;
      }

      document.getElementById('event-modal').classList.remove('active');

      const adminScreen = document.getElementById('screen-admin');
      if (adminScreen) {
        adminScreen.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        adminScreen.querySelector('#admin-view-calendrier')?.classList.add('active');
        adminScreen.querySelectorAll('[data-admin-target]').forEach(b => b.classList.remove('active'));
        adminScreen.querySelector('[data-admin-target="calendrier"]')?.classList.add('active');
      }

      await loadAdminEvents();
      alert("✅ Événement ajouté au calendrier !");

    } finally {
      isSubmittingEvent = false;
      btn.disabled = false;
      btn.textContent = oldText;
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', attachEventSubmitListener);
} else {
  attachEventSubmitListener();
}

async function loadAdminEvents() {
  const container = document.getElementById('admin-events-list');
  if (!container) return;

  const { data, error } = await supabase
    .from('evenements')
    .select('*')
    .order('date_evenement', { ascending: true });

  if (error) {
    container.innerHTML = '<p style="color: red; text-align: center;">Erreur de chargement.</p>';
    return;
  }

  if (!data || data.length === 0) {
    container.innerHTML = '<p style="color: gray; text-align: center;">Aucun événement prévu.</p>';
    return;
  }

  container.innerHTML = data.map(ev => `
    <div class="profile-card" style="margin-bottom: 10px; border-left: 3px solid var(--accent); position: relative;">
      <p style="font-size: 0.75rem; color: gray;">${new Date(ev.date_evenement).toLocaleString('fr-FR')}</p>
      <h4 style="color: #fff; margin: 5px 0; padding-right: 40px;">${ev.titre} <span style="font-size: 0.7rem; color: var(--accent);">(${ev.type_evenement})</span></h4>
      <p style="font-size: 0.85rem; color: #cbd5e1;">${ev.description || ''}</p>
      <p style="font-size: 0.8rem; color: var(--text-dim); margin-top: 5px;">Cible : <strong>${ev.clan_cible}</strong></p>
      <button type="button"
              class="btn-action btn-supprimer"
              style="position: absolute; top: 10px; right: 10px; padding: 6px 10px; font-size: 0.75rem; width: auto;"
              onclick="supprimerEvenement('${ev.id}')"
              title="Supprimer cet événement">🗑️</button>
    </div>
  `).join('');
}

window.supprimerEvenement = async function(eventId) {
  if (!eventId) { alert("Erreur : ID événement manquant."); return; }
  if (!confirm("⚠️ Supprimer cet événement ? Cette action est définitive.")) return;

  const { error } = await supabase.from('evenements').delete().eq('id', eventId);

  if (error) {
    alert("Erreur de suppression : " + error.message);
    return;
  }

  await loadAdminEvents();

  if (typeof myCalendar !== 'undefined' && myCalendar) {
    try {
      myCalendar.removeAllEvents();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase.from('profiles').select('clan').eq('id', user.id).maybeSingle();
        const monClan = profile?.clan || 'Aucun';
        const { data } = await supabase.from('evenements').select('*').order('date_evenement', { ascending: true });
        const visibles = (data || []).filter(ev => ev.clan_cible === 'Tous les clans' || ev.clan_cible === monClan);
        const formatted = visibles.map(ev => {
          let color = '#fbbf24';
          if (ev.type_evenement.includes('guerre')) color = '#ef4444';
          if (ev.type_evenement.includes('nuit')) color = '#60a5fa';
          if (ev.type_evenement.includes('rituel')) color = '#10b981';
          return {
            id: ev.id,
            title: ev.titre,
            start: ev.date_evenement,
            backgroundColor: color,
            borderColor: color,
            extendedProps: {
              description: ev.description,
              clan: ev.clan_cible,
              lieu: ev.details?.lieu || '',
              type: ev.type_evenement
            }
          };
        });
        myCalendar.addEventSource(formatted);
      }
    } catch (e) { console.warn("Refresh calendrier joueur échoué", e); }
  }

  const toast = document.getElementById('toast-success');
  if (toast) {
    const h4 = toast.querySelector('h4');
    const p = toast.querySelector('p');
    if (h4) h4.textContent = "Événement supprimé";
    if (p) p.textContent = "Il a été retiré du calendrier.";
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('show'), 50);
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.classList.add('hidden'), 500);
    }, 4000);
  }
};

async function loadPlayerEvents() {
  const calendarEl = document.getElementById('calendar');
  if(!calendarEl) return;

  if (!myCalendar) {
    if (typeof window.FullCalendar === 'undefined' && typeof FullCalendar === 'undefined') {
      calendarEl.innerHTML = '<p style="color: red; text-align: center;">Erreur : FullCalendar n\'a pas chargé. Vérifie ta connexion.</p>';
      return;
    }
    const FC = window.FullCalendar || FullCalendar;

    myCalendar = new FC.Calendar(calendarEl, {
      initialView: 'dayGridMonth',
      locale: 'fr',
      headerToolbar: {
        left: 'prev,next today',
        center: 'title',
        right: 'dayGridMonth,timeGridWeek,listWeek'
      },
      buttonText: { today: "Aujourd'hui", month: 'Mois', week: 'Semaine', list: 'Liste' },
      events: [],
      eventClick: function(info) {
        const props = info.event.extendedProps;
        alert(`📅 ${info.event.title}\n\n📍 Lieu : ${props.lieu || 'Non spécifié'}\n🏷️ Cible : ${props.clan}\n\n📝 ${props.description}`);
      },
      eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false }
    });
    myCalendar.render();
  }

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: profile } = await supabase.from('profiles').select('clan').eq('id', user.id).maybeSingle();
    const monClan = profile ? profile.clan : 'Aucun';

    const { data } = await supabase.from('evenements').select('*').order('date_evenement', { ascending: true });

    const eventsVisibles = (data || []).filter(ev => ev.clan_cible === 'Tous les clans' || ev.clan_cible === monClan);

    const formattedEvents = eventsVisibles.map(ev => {
      let color = '#fbbf24';
      if(ev.type_evenement.includes('guerre')) color = '#ef4444';
      if(ev.type_evenement.includes('nuit')) color = '#60a5fa';
      if(ev.type_evenement.includes('rituel')) color = '#10b981';

      return {
        id: ev.id,
        title: ev.titre,
        start: ev.date_evenement,
        backgroundColor: color,
        borderColor: color,
        extendedProps: {
          description: ev.description,
          clan: ev.clan_cible,
          lieu: ev.details?.lieu || '',
          type: ev.type_evenement
        }
      };
    });

    myCalendar.removeAllEvents();
    myCalendar.addEventSource(formattedEvents);

  } catch (err) { console.error("Erreur chargement des événements :", err); }
}