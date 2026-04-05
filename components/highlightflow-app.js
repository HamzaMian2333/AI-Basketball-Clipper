"use client";

import { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "highlightflow-next-project";

const SAMPLE_EVENTS = `00:18 Crowd erupts after a corner three from #7
01:09 Full-court steal turns into a breakaway dunk
02:25 Chase-down block saves the fast break
03:42 No-look pass sets up the game-tying layup
05:06 Coach celebration after a clutch defensive stop
06:14 Bench reaction after a deep buzzer beater`;

const DEFAULT_PROJECT = {
  projectName: "",
  sportType: "Basketball",
  teamNames: "",
  videoName: "",
  eventLog: SAMPLE_EVENTS,
  analysisProfile: "balanced",
  minimumScore: 55,
  preRoll: 4,
  postRoll: 6,
  timestampMode: "auto",
  moments: [],
  selectedMomentIds: [],
};

export default function HighlightFlowApp() {
  const [project, setProject] = useState(DEFAULT_PROJECT);
  const [videoUrl, setVideoUrl] = useState("");
  const [saveStatus, setSaveStatus] = useState("Autosave idle");
  const [playheadLabel, setPlayheadLabel] = useState("00:00");
  const [momentSearch, setMomentSearch] = useState("");
  const [reelIndex, setReelIndex] = useState(0);
  const [analysisNotice, setAnalysisNotice] = useState("");
  const sourceVideoRef = useRef(null);
  const sourcePreviewTimeoutRef = useRef(null);
  const saveStatusTimeoutRef = useRef(null);
  const reelSequenceTokenRef = useRef(0);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return;
    }

    try {
      const parsed = JSON.parse(stored);
      setProject({ ...DEFAULT_PROJECT, ...parsed, videoName: parsed.videoName || "" });
    } catch (error) {
      console.error("Unable to parse saved project", error);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (sourcePreviewTimeoutRef.current) {
        window.clearTimeout(sourcePreviewTimeoutRef.current);
      }
      if (saveStatusTimeoutRef.current) {
        window.clearTimeout(saveStatusTimeoutRef.current);
      }
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  useEffect(() => {
    if (!project.moments.length) {
      return;
    }

    setProject((current) => ({
      ...current,
      moments: current.moments.map((moment, index) => enrichMoment(moment, index, current)),
    }));
  }, [project.preRoll, project.postRoll, project.analysisProfile]);

  const visibleMoments = project.moments
    .filter((moment) => moment.isScoreEvent || moment.score >= project.minimumScore)
    .filter((moment) => {
      if (!momentSearch.trim()) {
        return true;
      }

      const haystack = [moment.title, moment.description, moment.tags.join(" ")].join(" ").toLowerCase();
      return haystack.includes(momentSearch.trim().toLowerCase());
    })
    .sort((left, right) => right.score - left.score);
  const detectedScoreMoments = project.moments.filter((moment) => moment.isScoreEvent);

  const selectedMoments = project.selectedMomentIds
    .map((id) => project.moments.find((moment) => moment.id === id))
    .filter(Boolean)
    .sort((left, right) => left.timestamp - right.timestamp);

  const reelDuration = selectedMoments.reduce((sum, moment) => sum + moment.duration, 0);
  const bestScore = selectedMoments.reduce((highest, moment) => Math.max(highest, moment.score), 0);
  const topMoment = [...visibleMoments].sort((left, right) => right.score - left.score)[0];
  const avgConfidence = visibleMoments.length
    ? Math.round(visibleMoments.reduce((sum, moment) => sum + moment.confidence, 0) / visibleMoments.length)
    : 0;

  function updateProject(patch, statusMessage = "Autosave updated") {
    setProject((current) => {
      const next = typeof patch === "function" ? patch(current) : { ...current, ...patch };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setSaveStatus(statusMessage);
      if (saveStatusTimeoutRef.current) {
        window.clearTimeout(saveStatusTimeoutRef.current);
      }
      saveStatusTimeoutRef.current = window.setTimeout(() => {
        setSaveStatus("Autosave idle");
      }, 1400);
      return next;
    });
  }

  function handleVideoUpload(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
    }

    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    updateProject({ videoName: file.name }, "Video attached");
  }

  function runAnalysis() {
    const lines = project.eventLog
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    const timestampMode = resolveTimestampMode(lines, project.timestampMode);

    const moments = dedupeMoments(
      lines
        .flatMap((line) => extractMomentsFromLine(line, timestampMode))
        .map((moment, index) => enrichMoment(moment, index, project)),
    ).sort((left, right) => left.timestamp - right.timestamp);

    setAnalysisNotice(
      timestampMode === "gameClock"
        ? "Detected game-clock timestamps. Clips may be off unless the log matches video elapsed time."
        : moments.length
          ? `Detected ${moments.length} clip candidates, including ${moments.filter((moment) => moment.isScoreEvent).length} made shots.`
          : "No clip candidates detected from the current log.",
    );

    updateProject(
      (current) => ({
        ...current,
        moments,
        selectedMomentIds: current.selectedMomentIds.filter((id) => moments.some((moment) => moment.id === id)),
      }),
      "AI moments generated",
    );
  }

  function clearMoments() {
    updateProject({ moments: [], selectedMomentIds: [] }, "Moments cleared");
  }

  function loadSampleProject() {
    const sampleProject = {
      ...DEFAULT_PROJECT,
      projectName: "District Semifinal Recap",
      sportType: "Basketball",
      teamNames: "Falcons vs Tigers",
      analysisProfile: "flashy",
      minimumScore: 55,
      preRoll: 5,
      postRoll: 7,
      timestampMode: "elapsed",
    };
    const moments = dedupeMoments(
      sampleProject.eventLog
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map(parseMomentLine)
        .map((moment, index) => enrichMoment(moment, index, sampleProject)),
    );

    updateProject(
      {
        ...sampleProject,
        moments,
      },
      "Sample project loaded",
    );
  }

  function addManualMoment() {
    const currentTime = Math.round(sourceVideoRef.current?.currentTime || 0);
    const manualMoment = enrichMoment(
      {
        timestamp: currentTime,
        title: "Manual review marker",
        description: `Manual marker at ${formatTime(currentTime)} during live review`,
      },
      project.moments.length + 1,
      project,
    );

    updateProject(
      (current) => ({
        ...current,
        moments: dedupeMoments([manualMoment, ...current.moments]).sort((a, b) => a.timestamp - b.timestamp),
      }),
      "Manual moment added",
    );
  }

  function jumpBy(seconds) {
    if (!sourceVideoRef.current) {
      return;
    }

    sourceVideoRef.current.currentTime = Math.max(0, sourceVideoRef.current.currentTime + seconds);
  }

  function previewMoment(moment) {
    if (!sourceVideoRef.current || !videoUrl) {
      return;
    }

    reelSequenceTokenRef.current = Date.now();
    playClipSegment(sourceVideoRef.current, moment, sourcePreviewTimeoutRef, () => {});
  }

  function toggleSelected(momentId) {
    updateProject(
      (current) => ({
        ...current,
        selectedMomentIds: current.selectedMomentIds.includes(momentId)
          ? current.selectedMomentIds.filter((id) => id !== momentId)
          : [...current.selectedMomentIds, momentId],
      }),
      "Reel updated",
    );
  }

  function addAllVisibleToReel() {
    updateProject(
      (current) => ({
        ...current,
        selectedMomentIds: dedupeIds([
          ...current.selectedMomentIds,
          ...current.moments.filter((moment) => moment.isScoreEvent).map((moment) => moment.id),
        ]),
      }),
      "All made shots added",
    );
  }

  function previewReel(startIndex = 0) {
    if (!sourceVideoRef.current || !videoUrl || !selectedMoments.length) {
      return;
    }

    const sequenceToken = Date.now();
    reelSequenceTokenRef.current = sequenceToken;
    playReelSequence(startIndex, sequenceToken);
  }

  function playReelSequence(startIndex, sequenceToken) {
    if (!sourceVideoRef.current || !selectedMoments.length) {
      return;
    }

    const moment = selectedMoments[startIndex];
    if (!moment) {
      return;
    }

    setReelIndex(startIndex);
    playClipSegment(sourceVideoRef.current, moment, sourcePreviewTimeoutRef, () => {
      if (reelSequenceTokenRef.current !== sequenceToken) {
        return;
      }

      const nextIndex = startIndex + 1;
      if (nextIndex < selectedMoments.length) {
        playReelSequence(nextIndex, sequenceToken);
      }
    });
  }

  function exportProject() {
    const payload = {
      exportedAt: new Date().toISOString(),
      ...project,
      selectedMoments,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slugify(project.projectName || "highlightflow-project")}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="page-shell">
      <header className="hero">
        <nav className="topbar">
          <div>
            <p className="eyebrow">AI Sports Video MVP</p>
            <h1>HighlightFlow AI</h1>
          </div>
          <button className="secondary-button" type="button" onClick={loadSampleProject}>
            Load Sample Project
          </button>
        </nav>

        <div className="hero-grid">
          <section className="hero-copy">
            <p className="hero-lead">
              Upload game footage, detect key moments, score clips by excitement, and build a
              highlight reel in one review workspace.
            </p>

            <div className="hero-metrics">
              <article>
                <strong>{project.moments.length}</strong>
                <span>Detected moments</span>
              </article>
              <article>
                <strong>{selectedMoments.length}</strong>
                <span>Reel clips</span>
              </article>
              <article>
                <strong>{reelDuration}s</strong>
                <span>Reel length</span>
              </article>
            </div>
          </section>

          <section className="hero-card">
            <h2>MVP Features</h2>
            <ul className="feature-list">
              <li>Local video upload and playback review</li>
              <li>React-based AI scoring workspace with reusable state</li>
              <li>Clip window tuning with pre-roll and post-roll controls</li>
              <li>Highlight queue with instant reel preview</li>
              <li>Autosave, sample projects, and JSON export</li>
            </ul>
          </section>
        </div>
      </header>

      <main className="workspace-grid">
        <section className="panel panel-upload">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">1. Source Footage</p>
              <h2>Upload Match Video</h2>
            </div>
            <span className="status-pill">{saveStatus}</span>
          </div>

          <div className="project-form">
            <label>
              Project name
              <input
                type="text"
                value={project.projectName}
                placeholder="Friday Night Lights"
                onChange={(event) => updateProject({ projectName: event.target.value }, "Project details updated")}
              />
            </label>
            <label>
              Sport
              <select
                value={project.sportType}
                onChange={(event) => updateProject({ sportType: event.target.value }, "Sport updated")}
              >
                <option value="Basketball">Basketball</option>
                <option value="Soccer">Soccer</option>
                <option value="Football">Football</option>
                <option value="Volleyball">Volleyball</option>
                <option value="Hockey">Hockey</option>
                <option value="Baseball">Baseball</option>
                <option value="Other">Other</option>
              </select>
            </label>
            <label>
              Team names
              <input
                type="text"
                value={project.teamNames}
                placeholder="Falcons vs Tigers"
                onChange={(event) => updateProject({ teamNames: event.target.value }, "Team names updated")}
              />
            </label>
            <label>
              Video file
              <input type="file" accept="video/*" onChange={handleVideoUpload} />
            </label>
          </div>

          <div className="video-stage">
            <video
              ref={sourceVideoRef}
              controls
              preload="metadata"
              src={videoUrl}
              onTimeUpdate={() => setPlayheadLabel(formatTime(sourceVideoRef.current?.currentTime || 0))}
            />
            {!videoUrl ? (
              <div className="video-placeholder">
                <p>
                  {project.videoName
                    ? `Last video: ${project.videoName}. Re-upload it to preview clips in this browser session.`
                    : "Upload a game video to unlock moment review and reel preview."}
                </p>
              </div>
            ) : null}
          </div>

          <div className="scrubber-tools">
            <button className="secondary-button" type="button" onClick={() => jumpBy(-5)}>
              -5s
            </button>
            <button className="primary-button" type="button" onClick={addManualMoment}>
              Mark Current Moment
            </button>
            <button className="secondary-button" type="button" onClick={() => jumpBy(5)}>
              +5s
            </button>
            <div className="time-readout">
              <span>Playhead</span>
              <strong>{playheadLabel}</strong>
            </div>
          </div>
        </section>

        <section className="panel panel-ai">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">2. AI Detection</p>
              <h2>Event Input and Scoring</h2>
            </div>
          </div>

          <label className="full-width">
            Transcript or event log
            <textarea
              rows={10}
              value={project.eventLog}
              placeholder="00:14 Crowd erupts after a deep three from #12"
              onChange={(event) => updateProject({ eventLog: event.target.value }, "Event log saved")}
            />
          </label>

          <div className="control-grid">
            <label>
              AI style
              <select
                value={project.analysisProfile}
                onChange={(event) =>
                  updateProject({ analysisProfile: event.target.value }, "AI profile updated")
                }
              >
                <option value="balanced">Balanced</option>
                <option value="flashy">Flashy plays</option>
                <option value="story">Storytelling</option>
                <option value="defense">Defense-first</option>
              </select>
            </label>

            <label>
              Minimum score
              <input
                type="range"
                min="20"
                max="95"
                step="5"
                value={project.minimumScore}
                onChange={(event) =>
                  updateProject({ minimumScore: Number(event.target.value) }, "Filter adjusted")
                }
              />
              <span>{project.minimumScore}</span>
            </label>

            <label>
              Pre-roll seconds
              <input
                type="number"
                min="0"
                max="20"
                value={project.preRoll}
                onChange={(event) =>
                  updateProject({ preRoll: normalizeWindowValue(event.target.value, 4) }, "Pre-roll updated")
                }
              />
            </label>

            <label>
              Timestamp mode
              <select
                value={project.timestampMode}
                onChange={(event) =>
                  updateProject({ timestampMode: event.target.value }, "Timestamp mode updated")
                }
              >
                <option value="auto">Auto-detect</option>
                <option value="elapsed">Video elapsed time</option>
                <option value="gameClock">Game clock</option>
              </select>
            </label>

            <label>
              Post-roll seconds
              <input
                type="number"
                min="1"
                max="30"
                value={project.postRoll}
                onChange={(event) =>
                  updateProject({ postRoll: normalizeWindowValue(event.target.value, 6) }, "Post-roll updated")
                }
              />
            </label>
          </div>

          <div className="action-row">
            <button className="primary-button" type="button" onClick={runAnalysis}>
              Run AI Detection
            </button>
            <button className="ghost-button" type="button" onClick={clearMoments}>
              Clear Moments
            </button>
          </div>

          <div className="insight-strip">
            <article>
              <span>Top trigger</span>
              <strong>{topMoment?.tags?.[0] || "None yet"}</strong>
            </article>
            <article>
              <span>Avg. confidence</span>
              <strong>{avgConfidence}%</strong>
            </article>
            <article>
              <span>Recommended reel</span>
              <strong>{detectedScoreMoments.length} made shots</strong>
            </article>
          </div>

          {analysisNotice ? <p className="analysis-notice">{analysisNotice}</p> : null}
        </section>

        <section className="panel panel-moments">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">3. Moment Library</p>
              <h2>Detected Highlights</h2>
            </div>
            <input
              type="search"
              value={momentSearch}
              placeholder="Search moments or tags"
              onChange={(event) => setMomentSearch(event.target.value)}
            />
          </div>

          <div className="moment-list">
            {visibleMoments.length ? (
              visibleMoments.map((moment) => (
                <article key={moment.id} className="moment-card">
                  <div className="moment-header">
                    <div>
                      <p className="moment-time">{formatTime(moment.timestamp)} marker</p>
                      <h3 className="moment-title">{moment.title}</h3>
                    </div>
                    <div className="moment-score-group">
                      <span className="moment-score">Score {moment.score}</span>
                      <span className="moment-confidence">{moment.confidence}% conf.</span>
                    </div>
                  </div>

                  <p className="moment-description">{moment.description}</p>

                  <div className="tag-row">
                    {moment.tags.map((tag) => (
                      <span key={`${moment.id}-${tag}`} className="tag">
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div className="clip-meta">
                    <span>
                      Clip {formatTime(moment.start)} - {formatTime(moment.end)}
                    </span>
                    <span>{moment.duration}s window</span>
                  </div>

                  <div className="action-row">
                    <button className="secondary-button" type="button" onClick={() => previewMoment(moment)}>
                      Jump to Clip
                    </button>
                    <button className="primary-button" type="button" onClick={() => toggleSelected(moment.id)}>
                      {project.selectedMomentIds.includes(moment.id) ? "Remove from Reel" : "Add to Reel"}
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <div className="empty-state">No moments match the current AI filter yet.</div>
            )}
          </div>
        </section>

        <section className="panel panel-reel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">4. Reel Builder</p>
              <h2>Selected Highlights</h2>
            </div>
          </div>

          <div className="reel-summary">
            <article>
              <span>Clips selected</span>
              <strong>{selectedMoments.length}</strong>
            </article>
            <article>
              <span>Total runtime</span>
              <strong>{formatTime(reelDuration)}</strong>
            </article>
            <article>
              <span>Best score</span>
              <strong>{bestScore}</strong>
            </article>
          </div>

          <div className="action-row">
            <button className="primary-button" type="button" onClick={() => previewReel(0)}>
              Play Reel In Main Player
            </button>
            <button className="secondary-button" type="button" onClick={addAllVisibleToReel}>
              Add All Shots Made
            </button>
            <button className="secondary-button" type="button" onClick={exportProject}>
              Export Project JSON
            </button>
          </div>

          <div className="selected-list">
            {selectedMoments.length ? (
              selectedMoments.map((moment, index) => (
                <article key={moment.id} className={`selected-card${index === reelIndex ? " selected-card-active" : ""}`}>
                  <div>
                    <p className="selected-time">
                      {formatTime(moment.start)} - {formatTime(moment.end)}
                    </p>
                    <h3 className="selected-title">{moment.title}</h3>
                  </div>
                  <div className="selected-meta">
                    <span>{moment.duration}s duration</span>
                    <span>Score {moment.score}</span>
                  </div>
                  <div className="action-row">
                    <button className="ghost-button" type="button" onClick={() => previewMoment(moment)}>
                      Play
                    </button>
                    <button className="ghost-button" type="button" onClick={() => toggleSelected(moment.id)}>
                      Remove
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <div className="empty-state">Build your highlight reel by adding moments from the library.</div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

function parseMomentLine(line) {
  const parsed = parseTimestampFromLine(line, "elapsed");
  return {
    timestamp: parsed.timestamp,
    title: parsed.body.slice(0, 58),
    description: parsed.body,
  };
}

function enrichMoment(moment, index, project) {
  const tags = inferTags(moment.description);
  const isScoreEvent = Boolean(moment.isScoreEvent || tags.includes("score"));
  const keywordScore = computeKeywordScore(tags);
  const profileBonus = computeProfileBonus(tags, project.analysisProfile);
  const scoreEventBonus = isScoreEvent ? 16 : 0;
  const scoreFloor = isScoreEvent ? 72 : 25;
  const score = clamp(
    Math.max(scoreFloor, keywordScore + profileBonus + scoreEventBonus + 38 + (index % 5) * 3),
    25,
    99,
  );
  const confidence = clamp(Math.round(score - 8 + tags.length * 2), 20, 98);
  const timestamp = moment.timestamp ?? 0;
  const start = Math.max(0, timestamp - Number(project.preRoll || 0));
  const end = timestamp + Number(project.postRoll || 0);
  const title = toTitleCase(moment.title);

  return {
    ...moment,
    id: moment.id || `${timestamp}-${index}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    timestamp,
    title,
    tags,
    isScoreEvent,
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
    [
      "score",
      [
        "goal",
        "three",
        "layup",
        "jumper",
        "buzzer",
        "dunk",
        "touchdown",
        "home run",
        "makes",
        "made",
        "scores",
        "scored",
        "free throw",
        "good!",
        "good ",
        "hits",
        "bucket",
        "pull-up",
      ],
    ],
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

function extractMomentsFromLine(line, timestampMode) {
  const parsed = parseTimestampFromLine(line, timestampMode);
  const description = parsed.description || "";
  const title = parsed.title || description.slice(0, 58) || "Untitled moment";
  const text = description.toLowerCase();
  const scoreFragments = [];

  if (isScoringPlay(text)) {
    scoreFragments.push(description);
  }

  const scoreUpdateMatch = description.match(/\b\d{1,3}\s*-\s*\d{1,3}\b/g);
  if (scoreUpdateMatch?.length) {
    scoreFragments.push(...scoreUpdateMatch.map((score) => `Score update ${score}`));
  }

  if (!scoreFragments.length) {
    return [
      {
        timestamp: parsed.timestamp,
        title,
        description,
        isScoreEvent: false,
      },
    ];
  }

  return scoreFragments.map((fragment, index) => ({
    timestamp: parsed.timestamp,
    title: index === 0 ? title : `${title} ${fragment}`,
    description: index === 0 ? description : `${description}. ${fragment}.`,
    isScoreEvent: true,
  }));
}

function parseTimestampFromLine(line, mode = "elapsed") {
  const safeLine = String(line || "").trim();
  const hhmmssMatch = safeLine.match(/(?:^|\s)(\d{1,2}):(\d{2}):(\d{2})(?=\s|$)/);
  if (hhmmssMatch) {
    const [, hh, mm, ss] = hhmmssMatch;
    const description = safeLine.replace(hhmmssMatch[0], " ").trim();
    return {
      timestamp: Number(hh) * 3600 + Number(mm) * 60 + Number(ss),
      body: description,
      title: description.slice(0, 58),
      description,
    };
  }

  const mmssMatch = safeLine.match(/(?:^|\s)(\d{1,2}):(\d{2})(?=\s|$)/);
  if (mmssMatch) {
    const [, mm, ss] = mmssMatch;
    const rawSeconds = Number(mm) * 60 + Number(ss);
    const description = safeLine.replace(mmssMatch[0], " ").trim();
    return {
      timestamp: mode === "gameClock" ? 0 : rawSeconds,
      body: description,
      title: description.slice(0, 58),
      description,
    };
  }

  return {
    timestamp: 0,
    body: safeLine,
    title: safeLine.slice(0, 58),
    description: safeLine,
  };
}

function isScoringPlay(text) {
  if (isMissedShot(text)) {
    return false;
  }

  return (
    /\b\d{1,3}\s*-\s*\d{1,3}\b/.test(text) ||
    [
      "makes",
      "made",
      "scores",
      "scored",
      "made free throw",
      "makes free throw",
      "makes 2-pt",
      "makes 3-pt",
      "made 2-pt",
      "made 3-pt",
      "2-pt",
      "3-pt",
      "2pt",
      "3pt",
      "goal",
      "three pointer",
      "three pointer",
      "three-pointer",
      "layup",
      "jumper",
      "dunk",
      "tip-in",
      "putback",
      "alley-oop",
      "hook shot",
      "fadeaway",
      "bank shot",
      "free throw",
      "touchdown",
      "home run",
      "bucket",
      "hits",
      "good ",
      "good!",
    ].some((keyword) => text.includes(keyword))
  );
}

function playClipSegment(video, moment, timeoutRef, onComplete) {
  if (!video) {
    return;
  }

  if (timeoutRef.current) {
    window.clearTimeout(timeoutRef.current);
  }

  const handleSeeked = () => {
    video.removeEventListener("seeked", handleSeeked);
    video.play().catch(() => {});
    timeoutRef.current = window.setTimeout(() => {
      video.pause();
      onComplete();
    }, Math.max(250, moment.duration * 1000));
  };

  if (video.readyState < 1) {
    const handleLoadedMetadata = () => {
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.addEventListener("seeked", handleSeeked, { once: true });
      video.currentTime = moment.start;
    };

    video.addEventListener("loadedmetadata", handleLoadedMetadata, { once: true });
    if (!video.src) {
      return;
    }
    video.load();
    return;
  }

  video.pause();
  if (Math.abs((video.currentTime || 0) - moment.start) < 0.05) {
    handleSeeked();
    return;
  }
  video.addEventListener("seeked", handleSeeked, { once: true });
  video.currentTime = moment.start;
}

function resolveTimestampMode(lines, selectedMode) {
  if (selectedMode && selectedMode !== "auto") {
    return selectedMode;
  }

  const timestamps = lines
    .map((line) => parseTimestampFromLine(line, "elapsed").timestamp)
    .filter((timestamp, index, array) => timestamp > 0 || array.length === 1);

  if (timestamps.length < 2) {
    return "elapsed";
  }

  let descendingCount = 0;
  for (let index = 1; index < timestamps.length; index += 1) {
    if (timestamps[index] < timestamps[index - 1]) {
      descendingCount += 1;
    }
  }

  return descendingCount > timestamps.length / 3 ? "gameClock" : "elapsed";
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

function normalizeWindowValue(value, fallback) {
  const parsed = Number(value);
  return Number.isNaN(parsed) ? fallback : parsed;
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

function dedupeIds(ids) {
  return [...new Set(ids)];
}

function isMissedShot(text) {
  return [
    "misses",
    "missed",
    "no good",
    "off the mark",
    "rimmed out",
    "wide left",
    "wide right",
    "blocked shot",
  ].some((keyword) => text.includes(keyword));
}
