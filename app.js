const STORAGE_KEY = "highlightflow-ai-project";

const sampleEvents = `00:18 Crowd erupts after a corner three from #7
01:09 Full-court steal turns into a breakaway dunk
02:25 Chase-down block saves the fast break
03:42 No-look pass sets up the game-tying layup
05:06 Coach celebration after a clutch defensive stop
06:14 Bench reaction after a deep buzzer beater`;

const state = {
  projectName: "",
  sportType: "Basketball",
  teamNames: "",
  videoName: "",
  videoObjectUrl: "",
  eventLog: "",
  analysisProfile: "balanced",
  minimumScore: 55,
  preRoll: 4,
  postRoll: 6,
  moments: [],
  selectedMomentIds: [],
  reelIndex: 0,
};

const els = {
  projectForm: document.querySelector("#projectForm"),
  projectName: document.querySelector("#projectName"),
  sportType: document.querySelector("#sportType"),
  teamNames: document.querySelector("#teamNames"),
  videoUpload: document.querySelector("#videoUpload"),
  sourceVideo: document.querySelector("#sourceVideo"),
  videoPlaceholder: document.querySelector("#videoPlaceholder"),
  saveStatus: document.querySelector("#saveStatus"),
  eventLog: document.querySelector("#eventLog"),
  analysisProfile: document.querySelector("#analysisProfile"),
  minimumScore: document.querySelector("#minimumScore"),
  minimumScoreLabel: document.querySelector("#minimumScoreLabel"),
  preRoll: document.querySelector("#preRoll"),
  postRoll: document.querySelector("#postRoll"),
  analyzeBtn: document.querySelector("#analyzeBtn"),
  clearMomentsBtn: document.querySelector("#clearMomentsBtn"),
  momentsList: document.querySelector("#momentsList"),
  selectedList: document.querySelector("#selectedList"),
  selectedCount: document.querySelector("#selectedCount"),
  totalRuntime: document.querySelector("#totalRuntime"),
  bestScore: document.querySelector("#bestScore"),
  metricMoments: document.querySelector("#metricMoments"),
  metricSelected: document.querySelector("#metricSelected"),
  metricDuration: document.querySelector("#metricDuration"),
  topTrigger: document.querySelector("#topTrigger"),
  avgConfidence: document.querySelector("#avgConfidence"),
  recommendedReel: document.querySelector("#recommendedReel"),
  markMomentBtn: document.querySelector("#markMomentBtn"),
  jumpBackBtn: document.querySelector("#jumpBackBtn"),
  jumpForwardBtn: document.querySelector("#jumpForwardBtn"),
  playheadLabel: document.querySelector("#playheadLabel"),
  previewReelBtn: document.querySelector("#previewReelBtn"),
  exportProjectBtn: document.querySelector("#exportProjectBtn"),
  reelVideo: document.querySelector("#reelVideo"),
  reelPlaceholder: document.querySelector("#reelPlaceholder"),
  loadSampleBtn: document.querySelector("#loadSampleBtn"),
  momentSearch: document.querySelector("#momentSearch"),
  momentCardTemplate: document.querySelector("#momentCardTemplate"),
  selectedCardTemplate: document.querySelector("#selectedCardTemplate"),
};

function init() {
  bindEvents();
  hydrateFromStorage();
  renderAll();
}

function bindEvents() {
  els.projectName.addEventListener("input", (event) => {
    state.projectName = event.target.value;
    persistState("Project details updated");
    renderSummary();
  });

  els.sportType.addEventListener("change", (event) => {
    state.sportType = event.target.value;
    persistState("Sport updated");
  });

  els.teamNames.addEventListener("input", (event) => {
    state.teamNames = event.target.value;
    persistState("Team names updated");
  });

  els.videoUpload.addEventListener("change", handleVideoUpload);

  els.eventLog.addEventListener("input", (event) => {
    state.eventLog = event.target.value;
    persistState("Event log saved");
  });

  els.analysisProfile.addEventListener("change", (event) => {
    state.analysisProfile = event.target.value;
    persistState("AI profile updated");
  });

  els.minimumScore.addEventListener("input", (event) => {
    state.minimumScore = Number(event.target.value);
    els.minimumScoreLabel.textContent = String(state.minimumScore);
    renderMoments();
    renderInsights();
    renderSummary();
    persistState("Filter adjusted");
  });

  els.preRoll.addEventListener("input", (event) => {
    state.preRoll = normalizeWindowValue(event.target.value, 4);
    persistState("Pre-roll updated");
  });

  els.postRoll.addEventListener("input", (event) => {
    state.postRoll = normalizeWindowValue(event.target.value, 6);
    persistState("Post-roll updated");
  });

  els.analyzeBtn.addEventListener("click", runAnalysis);
  els.clearMomentsBtn.addEventListener("click", clearMoments);
  els.markMomentBtn.addEventListener("click", addManualMoment);
  els.jumpBackBtn.addEventListener("click", () => seekBy(-5));
  els.jumpForwardBtn.addEventListener("click", () => seekBy(5));
  els.previewReelBtn.addEventListener("click", previewReel);
  els.exportProjectBtn.addEventListener("click", exportProject);
  els.loadSampleBtn.addEventListener("click", loadSampleProject);
  els.momentSearch.addEventListener("input", renderMoments);

  els.sourceVideo.addEventListener("timeupdate", () => {
    els.playheadLabel.textContent = formatTime(els.sourceVideo.currentTime || 0);
  });

  els.reelVideo.addEventListener("ended", playNextReelClip);
}

function hydrateFromStorage() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) {
    state.eventLog = sampleEvents;
    return;
  }

  try {
    const parsed = JSON.parse(stored);
    Object.assign(state, parsed);
    if (state.videoObjectUrl) {
      state.videoObjectUrl = "";
    }
  } catch (error) {
    console.error("Unable to parse saved project", error);
  }
}

function handleVideoUpload(event) {
  const [file] = event.target.files || [];
  if (!file) {
    return;
  }

  if (state.videoObjectUrl) {
    URL.revokeObjectURL(state.videoObjectUrl);
  }

  state.videoName = file.name;
  state.videoObjectUrl = URL.createObjectURL(file);
  els.sourceVideo.src = state.videoObjectUrl;
  els.videoPlaceholder.hidden = true;
  persistState("Video attached");
}

function runAnalysis() {
  const lines = state.eventLog
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const parsedMoments = lines
    .map(parseMomentLine)
    .filter(Boolean)
    .map((moment, index) => enrichMoment(moment, index));

  state.moments = dedupeMoments(parsedMoments);
  state.selectedMomentIds = state.selectedMomentIds.filter((id) =>
    state.moments.some((moment) => moment.id === id),
  );
  persistState("AI moments generated");
  renderAll();
}

function parseMomentLine(line) {
  const hhmmssMatch = line.match(/^(\d{1,2}):(\d{2}):(\d{2})\s+(.+)$/);
  const mmssMatch = line.match(/^(\d{1,2}):(\d{2})\s+(.+)$/);

  if (hhmmssMatch) {
    const [, hh, mm, ss, body] = hhmmssMatch;
    return {
      timestamp: Number(hh) * 3600 + Number(mm) * 60 + Number(ss),
      title: body.slice(0, 58),
      description: body,
    };
  }

  if (mmssMatch) {
    const [, mm, ss, body] = mmssMatch;
    return {
      timestamp: Number(mm) * 60 + Number(ss),
      title: body.slice(0, 58),
      description: body,
    };
  }

  if (!mmssMatch) {
    return {
      timestamp: 0,
      title: line.slice(0, 54),
      description: line,
    };
  }
}

function enrichMoment(moment, index) {
  const tags = inferTags(moment.description);
  const keywordScore = computeKeywordScore(tags);
  const profileBonus = computeProfileBonus(tags, state.analysisProfile);
  const score = clamp(keywordScore + profileBonus + 38 + (index % 5) * 3, 25, 99);
  const confidence = clamp(Math.round(score - 8 + tags.length * 2), 20, 98);
  const start = Math.max(0, moment.timestamp - state.preRoll);
  const end = moment.timestamp + state.postRoll;
  const title = toTitleCase(moment.title);

  return {
    id: `${moment.timestamp}-${index}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    timestamp: moment.timestamp,
    title,
    description: moment.description,
    tags,
    score,
    confidence,
    start,
    end,
    duration: end - start,
  };
}

function dedupeMoments(moments) {
  const seen = new Set();
  return moments.filter((moment) => {
    const key = `${moment.timestamp}-${moment.title}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function inferTags(description) {
  const text = description.toLowerCase();
  const tagPairs = [
    ["score", ["goal", "three", "shot", "layup", "jumper", "buzzer", "dunk", "touchdown", "home run"]],
    ["reaction", ["crowd", "erupts", "bench", "celebration", "roars", "coach"]],
    ["defense", ["block", "steal", "save", "stop", "interception", "tackle"]],
    ["assist", ["assist", "pass", "feed", "cross"]],
    ["clutch", ["clutch", "late", "game-tying", "winner", "buzzer"]],
    ["momentum", ["fast break", "run", "comeback", "spark"]],
  ];

  const tags = tagPairs
    .filter(([, keywords]) => keywords.some((keyword) => text.includes(keyword)))
    .map(([tag]) => tag);

  return tags.length ? tags : ["general"];
}

function computeKeywordScore(tags) {
  const weightMap = {
    score: 22,
    reaction: 14,
    defense: 16,
    assist: 10,
    clutch: 22,
    momentum: 12,
    general: 6,
  };

  return tags.reduce((total, tag) => total + (weightMap[tag] || 5), 0);
}

function computeProfileBonus(tags, profile) {
  const profileWeights = {
    balanced: { score: 6, reaction: 5, defense: 5, assist: 4, clutch: 7, momentum: 5 },
    flashy: { score: 10, reaction: 9, assist: 7, momentum: 6 },
    story: { reaction: 10, clutch: 9, momentum: 8, general: 5 },
    defense: { defense: 12, reaction: 5, clutch: 4 },
  };

  const weights = profileWeights[profile] || profileWeights.balanced;
  return tags.reduce((total, tag) => total + (weights[tag] || 0), 0);
}

function clearMoments() {
  state.moments = [];
  state.selectedMomentIds = [];
  persistState("Moments cleared");
  renderAll();
}

function addManualMoment() {
  const timestamp = Math.round(els.sourceVideo.currentTime || 0);
  const description = `Manual marker at ${formatTime(timestamp)} during live review`;
  const manualMoment = enrichMoment(
    {
      timestamp,
      title: "Manual review marker",
      description,
    },
    state.moments.length + 1,
  );

  state.moments = dedupeMoments([manualMoment, ...state.moments]).sort((a, b) => a.timestamp - b.timestamp);
  persistState("Manual moment added");
  renderAll();
}

function seekBy(seconds) {
  if (!els.sourceVideo.src) {
    return;
  }

  const nextTime = Math.max(0, (els.sourceVideo.currentTime || 0) + seconds);
  els.sourceVideo.currentTime = nextTime;
}

function previewReel() {
  const selected = getSelectedMoments();
  if (!selected.length || !els.sourceVideo.src) {
    return;
  }

  state.reelIndex = 0;
  els.reelVideo.src = els.sourceVideo.src;
  els.reelPlaceholder.hidden = true;
  playReelClip(selected[0]);
}

function playReelClip(moment) {
  els.reelVideo.currentTime = moment.start;
  els.reelVideo.play();

  clearTimeout(playReelClip.timeoutId);
  playReelClip.timeoutId = window.setTimeout(() => {
    els.reelVideo.pause();
    playNextReelClip();
  }, moment.duration * 1000);
}

function playNextReelClip() {
  const selected = getSelectedMoments();
  if (!selected.length) {
    return;
  }

  state.reelIndex += 1;
  if (state.reelIndex >= selected.length) {
    state.reelIndex = 0;
    return;
  }

  playReelClip(selected[state.reelIndex]);
}

function exportProject() {
  const payload = {
    exportedAt: new Date().toISOString(),
    projectName: state.projectName || "Untitled HighlightFlow Project",
    sportType: state.sportType,
    teamNames: state.teamNames,
    videoName: state.videoName,
    analysisProfile: state.analysisProfile,
    minimumScore: state.minimumScore,
    preRoll: state.preRoll,
    postRoll: state.postRoll,
    moments: state.moments,
    selectedMoments: getSelectedMoments(),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slugify(payload.projectName)}-highlights.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function loadSampleProject() {
  state.projectName = "District Semifinal Recap";
  state.sportType = "Basketball";
  state.teamNames = "Falcons vs Tigers";
  state.eventLog = sampleEvents;
  state.analysisProfile = "flashy";
  state.minimumScore = 55;
  state.preRoll = 5;
  state.postRoll = 7;
  runAnalysis();
  persistState("Sample project loaded");
}

function renderAll() {
  syncInputs();
  renderVideoState();
  renderMoments();
  renderSelected();
  renderInsights();
  renderSummary();
}

function syncInputs() {
  els.projectName.value = state.projectName;
  els.sportType.value = state.sportType;
  els.teamNames.value = state.teamNames;
  els.eventLog.value = state.eventLog;
  els.analysisProfile.value = state.analysisProfile;
  els.minimumScore.value = String(state.minimumScore);
  els.minimumScoreLabel.textContent = String(state.minimumScore);
  els.preRoll.value = String(state.preRoll);
  els.postRoll.value = String(state.postRoll);

  if (state.videoObjectUrl) {
    els.sourceVideo.src = state.videoObjectUrl;
  }
}

function renderVideoState() {
  const hasVideo = Boolean(els.sourceVideo.src);
  els.videoPlaceholder.hidden = hasVideo;
  if (!hasVideo && state.videoName) {
    els.videoPlaceholder.innerHTML = `<p>Last video: <strong>${state.videoName}</strong><br />Re-upload the file to preview clips again in this browser session.</p>`;
  }
}

function renderMoments() {
  const query = els.momentSearch.value.trim().toLowerCase();
  const filtered = state.moments.filter((moment) => {
    if (moment.score < state.minimumScore) {
      return false;
    }

    if (!query) {
      return true;
    }

    return [moment.title, moment.description, moment.tags.join(" ")]
      .join(" ")
      .toLowerCase()
      .includes(query);
  });

  els.momentsList.innerHTML = "";

  if (!filtered.length) {
    els.momentsList.innerHTML = `<div class="empty-state">No moments match the current AI filter yet.</div>`;
    return;
  }

  filtered
    .sort((left, right) => right.score - left.score)
    .forEach((moment) => {
      const node = els.momentCardTemplate.content.firstElementChild.cloneNode(true);
      node.querySelector(".moment-time").textContent = `${formatTime(moment.timestamp)} marker`;
      node.querySelector(".moment-title").textContent = moment.title;
      node.querySelector(".moment-description").textContent = moment.description;
      node.querySelector(".moment-score").textContent = `Score ${moment.score}`;
      node.querySelector(".moment-confidence").textContent = `${moment.confidence}% conf.`;
      node.querySelector(".clip-meta").innerHTML = `
        <span>Clip ${formatTime(moment.start)} - ${formatTime(moment.end)}</span>
        <span>${moment.duration}s window</span>
      `;

      const tagRow = node.querySelector(".tag-row");
      moment.tags.forEach((tag) => {
        const badge = document.createElement("span");
        badge.className = "tag";
        badge.textContent = tag;
        tagRow.appendChild(badge);
      });

      node.querySelector(".preview-moment").addEventListener("click", () => previewMoment(moment));
      const addButton = node.querySelector(".add-moment");
      addButton.textContent = state.selectedMomentIds.includes(moment.id) ? "Remove from Reel" : "Add to Reel";
      addButton.addEventListener("click", () => toggleSelected(moment.id));
      els.momentsList.appendChild(node);
    });
}

function renderSelected() {
  const selected = getSelectedMoments();
  els.selectedList.innerHTML = "";

  if (!selected.length) {
    els.selectedList.innerHTML = `<div class="empty-state">Build your highlight reel by adding moments from the library.</div>`;
  } else {
    selected.forEach((moment) => {
      const node = els.selectedCardTemplate.content.firstElementChild.cloneNode(true);
      node.querySelector(".selected-time").textContent = `${formatTime(moment.start)} - ${formatTime(moment.end)}`;
      node.querySelector(".selected-title").textContent = moment.title;
      node.querySelector(".selected-meta").innerHTML = `
        <span>${moment.duration}s duration</span>
        <span>Score ${moment.score}</span>
      `;
      node.querySelector(".play-selected").addEventListener("click", () => previewMoment(moment));
      node.querySelector(".remove-selected").addEventListener("click", () => toggleSelected(moment.id));
      els.selectedList.appendChild(node);
    });
  }

  const totalRuntime = selected.reduce((sum, moment) => sum + moment.duration, 0);
  const bestScore = selected.reduce((highest, moment) => Math.max(highest, moment.score), 0);
  els.selectedCount.textContent = String(selected.length);
  els.totalRuntime.textContent = formatTime(totalRuntime);
  els.bestScore.textContent = String(bestScore);
}

function renderInsights() {
  const visible = state.moments.filter((moment) => moment.score >= state.minimumScore);
  const topMoment = [...visible].sort((left, right) => right.score - left.score)[0];
  const topTag = topMoment?.tags?.[0] || "None yet";
  const avgConfidence = visible.length
    ? Math.round(visible.reduce((sum, moment) => sum + moment.confidence, 0) / visible.length)
    : 0;

  els.topTrigger.textContent = topTag;
  els.avgConfidence.textContent = `${avgConfidence}%`;
  els.recommendedReel.textContent = `${Math.min(visible.length, 8)} clips`;
}

function renderSummary() {
  const selected = getSelectedMoments();
  const totalRuntime = selected.reduce((sum, moment) => sum + moment.duration, 0);
  els.metricMoments.textContent = String(state.moments.length);
  els.metricSelected.textContent = String(selected.length);
  els.metricDuration.textContent = `${totalRuntime}s`;
}

function previewMoment(moment) {
  if (!els.sourceVideo.src) {
    return;
  }

  window.clearTimeout(previewMoment.timeoutId);
  els.sourceVideo.currentTime = moment.start;
  els.sourceVideo.play();
  previewMoment.timeoutId = window.setTimeout(() => {
    els.sourceVideo.pause();
  }, moment.duration * 1000);
}

function toggleSelected(momentId) {
  if (state.selectedMomentIds.includes(momentId)) {
    state.selectedMomentIds = state.selectedMomentIds.filter((id) => id !== momentId);
  } else {
    state.selectedMomentIds = [...state.selectedMomentIds, momentId];
  }

  persistState("Reel updated");
  renderSelected();
  renderSummary();
}

function getSelectedMoments() {
  return state.selectedMomentIds
    .map((id) => state.moments.find((moment) => moment.id === id))
    .filter(Boolean)
    .sort((left, right) => left.timestamp - right.timestamp);
}

function persistState(message) {
  const serializableState = {
    ...state,
    videoObjectUrl: state.videoObjectUrl,
  };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(serializableState));
  els.saveStatus.textContent = message;
  window.clearTimeout(persistState.timeoutId);
  persistState.timeoutId = window.setTimeout(() => {
    els.saveStatus.textContent = "Autosave idle";
  }, 1400);
}

function normalizeWindowValue(value, fallback) {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    return fallback;
  }

  return parsed;
}

function formatTime(totalSeconds) {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function toTitleCase(text) {
  return text.replace(/\w\S*/g, (word) => word[0].toUpperCase() + word.slice(1));
}

function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

init();
