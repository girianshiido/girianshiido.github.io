import { useEffect, useMemo, useRef, useState } from "react";

import { makeWordCards, PACKS, SERIES_SIZE, VARIANT_ORDER, type Pack } from "./packs";
import { useInstallation } from "./installation";

type WordCard = ReturnType<typeof makeWordCards>[number];
type Exercise = WordCard & WordCard["variants"][number];

type Piece = {
  id: number;
  text: string;
};

type ReviewItem = {
  key: string;
  dueAfter: number;
};

type ExerciseLocation = {
  level: number;
  exercise: number;
};

type SeriesBreak = {
  level: number;
  series: number;
  next: ExerciseLocation | null;
  completedLevel: boolean;
};

type NotebookFilter = "all" | "discovered" | "review" | "mastered";
type AppView = "home" | "notebook" | "sounds" | "adult" | "series" | "game" | "finish";

const LEVEL_LABELS = [
  { name: "Je découvre les syllabes", shortName: "Syllabes", description: "Assemble les mots qui ont plusieurs syllabes.", color: "#f6a85f" },
  { name: "Je remets les lettres en ordre", shortName: "Lettres", description: "Reconstitue chaque mot à partir des lettres mélangées.", color: "#e98296" },
];
const SETTINGS_STORAGE_KEY = "ma-dictee-reglages-v1";
const PACK_STORAGE_KEY = "ma-dictee-pack-v1";

function Drawing({ word }: { word: Pick<WordCard, "image"> }) {
  return <img className="word-drawing" src={word.image} alt="" draggable={false} />;
}

function shuffle<T>(values: T[]) {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeDeck(word: Exercise, shouldShuffle = true) {
  const pieces = word.pieces.map((text, id) => ({ id, text }));
  if (!shouldShuffle) return pieces;
  const mixed = shuffle(pieces);
  if (
    mixed.length > 1 &&
    mixed.every((piece, index) => piece.text === pieces[index].text)
  ) {
    const different = mixed.findIndex((piece) => piece.text !== mixed[0].text);
    if (different !== -1) [mixed[0], mixed[different]] = [mixed[different], mixed[0]];
  }
  return mixed;
}

function exerciseKey(levelIndex: number, exercise: Exercise) {
  return `${levelIndex}:${exercise.entryId}:${exercise.id}`;
}

function isPlayableVariant(variant: WordCard["variants"][number]) {
  return variant.id !== "syllables" || variant.pieces.length > 1;
}

function exerciseSeriesIndex(index: number) {
  return Math.floor(index / SERIES_SIZE);
}

export default function App() {
  const [pack, setPack] = useState(() => {
    try {
      return PACKS.find((candidate) => candidate.id === localStorage.getItem(PACK_STORAGE_KEY)) ?? PACKS[0];
    } catch {
      return PACKS[0];
    }
  });
  const installation = useInstallation();
  function choosePack(id: string) {
    const selected = PACKS.find((candidate) => candidate.id === id);
    if (!selected) return;
    setPack(selected);
    try { localStorage.setItem(PACK_STORAGE_KEY, id); } catch { /* Session de jeu uniquement. */ }
  }
  return <Game key={pack.id} pack={pack} choosePack={choosePack} installation={installation} />;
}

function Game({ pack, choosePack, installation }: {
  pack: Pack;
  choosePack: (id: string) => void;
  installation: ReturnType<typeof useInstallation>;
}) {
  const words = useMemo(() => makeWordCards(pack), [pack]);
  const levels = LEVEL_LABELS;
  const exercises = useMemo(
    () => VARIANT_ORDER.map((_, phase) => words
      .map((word): Exercise => ({ ...word, ...word.variants[phase] }))
      .filter(isPlayableVariant)),
    [words],
  );
  const firstLevelIndex = exercises.findIndex((items) => items.length > 0);
  const totalLevels = levels.length - firstLevelIndex;
  const seriesCounts = exercises.map((items) => Math.ceil(items.length / SERIES_SIZE));
  const storageKey = `ma-dictee-progression-v1:${pack.id}`;
  const reviewStorageKey = `ma-dictee-revisions-v1:${pack.id}`;

  function findExerciseLocation(key: string): ExerciseLocation | null {
    for (let level = 0; level < exercises.length; level += 1) {
      const exercise = exercises[level].findIndex((item) => exerciseKey(level, item) === key);
      if (exercise !== -1) return { level, exercise };
    }
    return null;
  }

  const [view, setView] = useState<AppView>("home");
  const [levelIndex, setLevelIndex] = useState(firstLevelIndex);
  const [exerciseIndex, setExerciseIndex] = useState(0);
  const [deck, setDeck] = useState<Piece[]>(() => makeDeck(exercises[firstLevelIndex][0]));
  const [placed, setPlaced] = useState<Array<number | null>>(
    () => Array(exercises[firstLevelIndex][0].pieces.length).fill(null),
  );
  const [feedback, setFeedback] = useState<"idle" | "oops" | "success">("idle");
  const [completed, setCompleted] = useState<string[]>([]);
  const [journeyMode, setJourneyMode] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [mistakeCount, setMistakeCount] = useState(0);
  const [hintPieceText, setHintPieceText] = useState<string | null>(null);
  const [supportReturn, setSupportReturn] = useState<{ level: number; exercise: number } | null>(null);
  const [reviewQueue, setReviewQueue] = useState<ReviewItem[]>([]);
  const [successCount, setSuccessCount] = useState(0);
  const [reviewMode, setReviewMode] = useState(false);
  const [reviewReturn, setReviewReturn] = useState<ExerciseLocation | null>(null);
  const [finishAfterReview, setFinishAfterReview] = useState(false);
  const [needsReviewKey, setNeedsReviewKey] = useState<string | null>(null);
  const [dragPoint, setDragPoint] = useState<{ id: number; x: number; y: number } | null>(null);
  const [notebookFilter, setNotebookFilter] = useState<NotebookFilter>("all");
  const [shuffleCards, setShuffleCards] = useState(true);
  const [showSlotSizes, setShowSlotSizes] = useState(true);
  const [adultResetArmed, setAdultResetArmed] = useState(false);
  const [seriesBreak, setSeriesBreak] = useState<SeriesBreak | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const feedbackTimerRef = useRef<number | null>(null);

  const level = levels[levelIndex];
  const levelExercises = exercises[levelIndex];
  const currentWord = levelExercises[exerciseIndex];
  const remaining = deck.filter((piece) => !placed.includes(piece.id));
  const placedCount = placed.filter((pieceId) => pieceId !== null).length;
  const completedSet = useMemo(() => new Set(completed), [completed]);
  const reviewKeySet = useMemo(() => new Set(reviewQueue.map((item) => item.key)), [reviewQueue]);
  const totalWords = words.length;
  const totalExercises = exercises.reduce((sum, items) => sum + items.length, 0);
  const completedExerciseCount = exercises.reduce((sum, _, index) => sum + levelProgress(index).count, 0);
  const progressLabel = `${completedExerciseCount} défi${completedExerciseCount > 1 ? "s réussis" : " réussi"} sur ${totalExercises}`;
  const currentSeriesIndex = exerciseSeriesIndex(exerciseIndex);
  const currentSeriesExerciseIndexes = levelExercises.flatMap((_, index) =>
    exerciseSeriesIndex(index) === currentSeriesIndex ? [index] : [],
  );
  const currentSeriesPosition = currentSeriesExerciseIndexes.indexOf(exerciseIndex);
  const supportExerciseIndex = levelIndex === 1
    ? exercises[0].findIndex((exercise) => exercise.entryId === currentWord.entryId)
    : -1;
  const returnExercise = supportReturn
    ? exercises[supportReturn.level][supportReturn.exercise]
    : null;
  const syllablesComplete = exercises[0].every((exercise) => completedSet.has(exerciseKey(0, exercise)));
  const notebookEntries = useMemo(
    () => words.map((word) => {
      const variants = word.variants.map((variant, phase) => ({
        ...variant,
        key: exerciseKey(phase, { ...word, ...variant }),
      }));
      const playableVariants = variants.filter(isPlayableVariant);
      const completedVariants = playableVariants.filter((variant) => completedSet.has(variant.key)).length;
      return {
        word,
        variants: playableVariants,
        completedVariants,
        discovered: variants.some((variant) => completedSet.has(variant.key)),
        mastered: completedVariants === playableVariants.length,
        needsReview: playableVariants.some((variant) => reviewKeySet.has(variant.key)),
      };
    }),
    [words, completedSet, reviewKeySet],
  );
  const discoveredWords = notebookEntries.filter((entry) => entry.discovered).length;
  const masteredWords = notebookEntries.filter((entry) => entry.mastered).length;
  const reviewWords = notebookEntries.filter((entry) => entry.needsReview).length;
  const visibleNotebookEntries = notebookEntries.filter((entry) => {
    if (notebookFilter === "discovered") return entry.discovered;
    if (notebookFilter === "review") return entry.needsReview;
    if (notebookFilter === "mastered") return entry.mastered;
    return true;
  });
  const wordsById = useMemo(
    () => new Map(pack.words.map((entry, index) => [entry.id, words[index]])),
    [pack, words],
  );

  useEffect(() => {
    try {
      const keyAliases = new Map<string, string>();
      const playableKeys = new Set<string>();
      words.forEach((word) => {
        word.variants.forEach((variant, level) => {
          const key = exerciseKey(level, { ...word, ...variant });
          keyAliases.set(key, key);
          keyAliases.set(`${level}:${word.previousWord}:${variant.id}`, key);
          if (isPlayableVariant(variant)) playableKeys.add(key);
        });
      });
      const resolveKey = (value: unknown) => typeof value === "string" ? keyAliases.get(value) : undefined;
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const restored = JSON.parse(saved);
        if (Array.isArray(restored)) {
          window.setTimeout(
            () => {
              const keys = restored.map(resolveKey).filter((key): key is string => key !== undefined);
              setCompleted([...new Set<string>(keys)]);
            },
            0,
          );
        }
      }

      const savedReviews = window.localStorage.getItem(reviewStorageKey);
      if (savedReviews) {
        const restored = JSON.parse(savedReviews);
        if (restored && typeof restored === "object") {
          const counter = typeof restored.successCount === "number" ? restored.successCount : 0;
          const queue = Array.isArray(restored.queue)
            ? restored.queue.flatMap((item: ReviewItem | null) => {
              const key = resolveKey(item?.key);
              return key && playableKeys.has(key) && typeof item?.dueAfter === "number"
                ? [{ key, dueAfter: item.dueAfter }]
                : [];
            })
            : [];
          window.setTimeout(() => {
            setSuccessCount(counter);
            setReviewQueue(queue);
          }, 0);
        }
      }

      const savedSettings = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (savedSettings) {
        const restored = JSON.parse(savedSettings);
        if (restored && typeof restored === "object") {
          window.setTimeout(() => {
            if (typeof restored.shuffleCards === "boolean") setShuffleCards(restored.shuffleCards);
            if (typeof restored.showSlotSizes === "boolean") setShowSlotSizes(restored.showSlotSizes);
          }, 0);
        }
      }
    } catch {
      // The game still works if private browsing blocks storage.
    }

  }, [words, storageKey, reviewStorageKey]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      stopRecording();
      audioRef.current?.removeAttribute("src");
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
  }, [view]);

  function stopRecording() {
    const audio = audioRef.current;
    if (!audio) return;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
  }

  function playRecording(word: Pick<WordCard, "audio">, nextWord?: Pick<WordCard, "audio">) {
    stopRecording();
    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.preload = "auto";
    setAudioError(false);

    function playClip(source: string, next?: string) {
      function onError() {
        if (audio.onerror !== onError) return;
        audio.onerror = null;
        audio.onended = null;
        if (next) playClip(next);
        else setAudioError(true);
      }

      audio.onended = next ? () => { if (audio.ended) playClip(next); } : null;
      audio.onerror = onError;
      audio.src = source;
      void audio.play().catch(onError);
    }

    playClip(word.audio, nextWord?.audio);
  }

  function loadWord(nextLevel: number, nextExercise: number, playNow = true) {
    const selected = exercises[nextLevel][nextExercise];
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    setLevelIndex(nextLevel);
    setExerciseIndex(nextExercise);
    setDeck(makeDeck(selected, shuffleCards));
    setPlaced(Array(selected.pieces.length).fill(null));
    setFeedback("idle");
    setMistakeCount(0);
    setHintPieceText(null);
    if (playNow) playRecording(selected);
  }

  function startLevel(index: number, progressive = false, startExercise = 0) {
    setSupportReturn(null);
    setReviewMode(false);
    setReviewReturn(null);
    setFinishAfterReview(false);
    setNeedsReviewKey(null);
    setSeriesBreak(null);
    setJourneyMode(progressive);
    setView("game");
    loadWord(index, startExercise, true);
  }

  function startJourney() {
    for (let li = 0; li < levels.length; li += 1) {
      const ei = exercises[li].findIndex(
        (exercise) => !completedSet.has(exerciseKey(li, exercise)),
      );
      if (ei !== -1) {
        startLevel(li, true, ei);
        return;
      }
    }
    stopRecording();
    setView("finish");
  }

  function saveSuccess() {
    const key = exerciseKey(levelIndex, currentWord);
    if (!completedSet.has(key)) {
      const next = [...completed, key];
      setCompleted(next);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Progress simply remains session-only.
      }
    }
  }

  function saveReviewState(nextSuccessCount: number, nextQueue: ReviewItem[]) {
    setSuccessCount(nextSuccessCount);
    setReviewQueue(nextQueue);
    try {
      window.localStorage.setItem(
        reviewStorageKey,
        JSON.stringify({ successCount: nextSuccessCount, queue: nextQueue }),
      );
    } catch {
      // Reviews simply remain session-only.
    }
  }

  function recordPracticeOutcome() {
    const key = exerciseKey(levelIndex, currentWord);
    const nextSuccessCount = successCount + 1;
    let nextQueue = reviewQueue.filter((item) => item.key !== key);
    const neededSupport = needsReviewKey === key;

    if (reviewMode && mistakeCount > 0) {
      nextQueue = [...nextQueue, { key, dueAfter: nextSuccessCount + 3 }];
    } else if (!supportReturn && (mistakeCount > 0 || neededSupport)) {
      nextQueue = [...nextQueue, { key, dueAfter: nextSuccessCount + 4 }];
    }

    if (neededSupport) setNeedsReviewKey(null);
    saveReviewState(nextSuccessCount, nextQueue);
  }

  function placePiece(id: number) {
    if (feedback !== "idle" || placed.includes(id)) return;
    if (deck.find((piece) => piece.id === id)?.text === hintPieceText) setHintPieceText(null);
    const emptyIndex = placed.findIndex((pieceId) => pieceId === null);
    if (emptyIndex === -1) return;
    const nextPlaced = [...placed];
    nextPlaced[emptyIndex] = id;
    setPlaced(nextPlaced);

    const lastPiece = nextPlaced.every((pieceId) => pieceId !== null);
    playRecording({ audio: currentWord.clips[id] }, lastPiece ? currentWord : undefined);
    if (!lastPiece) return;

    const answer = currentWord.slots.map((slot) =>
      typeof slot === "string" ? slot : deck.find((piece) => piece.id === nextPlaced[slot])?.text,
    ).join("");
    if (answer === currentWord.word) {
      setFeedback("success");
      saveSuccess();
      recordPracticeOutcome();
      return;
    }

    setFeedback("oops");
    setMistakeCount((count) => count + 1);
    setHintPieceText(currentWord.pieces[0]);
    feedbackTimerRef.current = window.setTimeout(() => {
      setPlaced(Array(currentWord.pieces.length).fill(null));
      setFeedback("idle");
    }, 950);
  }

  function trySimplerVersion() {
    if (supportExerciseIndex === -1) return;
    setNeedsReviewKey(exerciseKey(levelIndex, currentWord));
    setSupportReturn({ level: levelIndex, exercise: exerciseIndex });
    loadWord(0, supportExerciseIndex, true);
  }

  function beginReview(
    location: ExerciseLocation,
    returnTo: ExerciseLocation | null,
    finishAfter = false,
  ) {
    setReviewMode(true);
    setReviewReturn(returnTo);
    setFinishAfterReview(finishAfter);
    setSupportReturn(null);
    setView("game");
    loadWord(location.level, location.exercise, true);
  }

  function beginDueReview(returnTo: ExerciseLocation | null, finishAfter = false) {
    const currentKey = exerciseKey(levelIndex, currentWord);
    const dueItem = [...reviewQueue]
      .sort((first, second) => first.dueAfter - second.dueAfter)
      .find((item) => item.dueAfter <= successCount && item.key !== currentKey);
    const location = dueItem ? findExerciseLocation(dueItem.key) : null;
    if (!location) return false;
    beginReview(location, returnTo, finishAfter);
    return true;
  }

  function reviewFragileWord() {
    const firstReview = [...reviewQueue].sort((first, second) => first.dueAfter - second.dueAfter)[0];
    const location = firstReview ? findExerciseLocation(firstReview.key) : null;
    if (location) beginReview(location, null, true);
  }

  function removePiece(index: number) {
    if (feedback !== "idle") return;
    const removedId = placed[index];
    if (removedId === null) return;
    setPlaced((current) => current.map((pieceId, placedIndex) => placedIndex === index ? null : pieceId));
    setDeck((current) => {
      const removedPiece = current.find((piece) => piece.id === removedId);
      return removedPiece
        ? [...current.filter((piece) => piece.id !== removedId), removedPiece]
        : current;
    });
  }

  function goNext() {
    if (supportReturn) {
      const target = supportReturn;
      setSupportReturn(null);
      loadWord(target.level, target.exercise, true);
      return;
    }

    if (reviewMode) {
      const target = reviewReturn;
      const shouldFinish = finishAfterReview;
      setReviewMode(false);
      setReviewReturn(null);
      setFinishAfterReview(false);
      if (target) {
        loadWord(target.level, target.exercise, true);
      } else if (shouldFinish) {
        stopRecording();
        setView("finish");
      } else {
        stopRecording();
        setView("home");
      }
      return;
    }

    if (journeyMode) {
      for (let li = levelIndex; li < exercises.length; li += 1) {
        const firstIndex = li === levelIndex ? exerciseIndex + 1 : 0;
        const nextExercise = exercises[li].findIndex(
          (exercise, index) => index >= firstIndex && !completedSet.has(exerciseKey(li, exercise)),
        );
        if (nextExercise !== -1) {
          const nextLocation = { level: li, exercise: nextExercise };
          const nextSeries = exerciseSeriesIndex(nextExercise);
          if (
            isSeriesComplete(levelIndex, currentSeriesIndex) &&
            (li !== levelIndex || nextSeries !== currentSeriesIndex)
          ) {
            showSeriesCelebration(nextLocation);
            return;
          }
          if (beginDueReview(nextLocation)) return;
          loadWord(li, nextExercise, true);
          return;
        }
      }
      if (isSeriesComplete(levelIndex, currentSeriesIndex)) {
        showSeriesCelebration(null);
        return;
      }
      if (beginDueReview(null, true)) return;
      stopRecording();
      setView("finish");
      return;
    }

    let nextExercise = levelExercises.findIndex(
      (exercise, index) => index > exerciseIndex && !completedSet.has(exerciseKey(levelIndex, exercise)),
    );
    if (nextExercise === -1) {
      nextExercise = levelExercises.findIndex(
        (exercise) => !completedSet.has(exerciseKey(levelIndex, exercise)),
      );
    }
    if (nextExercise === -1) {
      if (isSeriesComplete(levelIndex, currentSeriesIndex)) {
        showSeriesCelebration(null);
        return;
      }
      nextExercise = (exerciseIndex + 1) % levelExercises.length;
    }
    const nextLocation = { level: levelIndex, exercise: nextExercise };
    const nextSeries = exerciseSeriesIndex(nextExercise);
    if (isSeriesComplete(levelIndex, currentSeriesIndex) && nextSeries !== currentSeriesIndex) {
      showSeriesCelebration(nextLocation);
      return;
    }
    if (beginDueReview(nextLocation)) return;
    loadWord(levelIndex, nextExercise, true);
  }

  function onPointerDown(event: React.PointerEvent, id: number) {
    if (feedback !== "idle") return;
    dragStartRef.current = { id, x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent, id: number) {
    const start = dragStartRef.current;
    if (!start || start.id !== id) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
      start.moved = true;
      setDragPoint({ id, x: event.clientX, y: event.clientY });
    }
  }

  function onPointerUp(event: React.PointerEvent, id: number) {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    setDragPoint(null);
    if (!start || start.id !== id || !start.moved) return;

    suppressClickRef.current = true;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 40);

    const rect = dropZoneRef.current?.getBoundingClientRect();
    if (
      rect &&
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    ) {
      placePiece(id);
    }
  }

  function startChosenLevel(index: number) {
    const firstIncomplete = exercises[index].findIndex(
      (exercise) => !completedSet.has(exerciseKey(index, exercise)),
    );
    startLevel(index, false, firstIncomplete === -1 ? 0 : firstIncomplete);
  }

  function practiceNotebookWord(word: WordCard) {
    const level = syllablesComplete ? 1 : 0;
    const index = exercises[level].findIndex((exercise) => exercise.entryId === word.entryId);
    if (index !== -1) startLevel(level, false, index);
  }

  function replayJourney() {
    try {
      window.localStorage.setItem(storageKey, "[]");
      window.localStorage.removeItem(reviewStorageKey);
    } catch {
      // The new journey can still start without persistent storage.
    }
    setCompleted([]);
    setReviewQueue([]);
    setSuccessCount(0);
    startLevel(firstLevelIndex, true, 0);
  }

  function saveSettings(nextShuffleCards: boolean, nextShowSlotSizes: boolean) {
    setShuffleCards(nextShuffleCards);
    setShowSlotSizes(nextShowSlotSizes);
    try {
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ shuffleCards: nextShuffleCards, showSlotSizes: nextShowSlotSizes }),
      );
    } catch {
      // The settings remain active for the current session.
    }
  }

  function clearAllProgress() {
    if (!adultResetArmed) {
      setAdultResetArmed(true);
      return;
    }
    try {
      window.localStorage.setItem(storageKey, "[]");
      window.localStorage.removeItem(reviewStorageKey);
    } catch {
      // The visible progress can still be cleared for the current session.
    }
    setCompleted([]);
    setReviewQueue([]);
    setSuccessCount(0);
    setAdultResetArmed(false);
  }

  function levelProgress(index: number) {
    const count = exercises[index].filter(
      (exercise) => completedSet.has(exerciseKey(index, exercise)),
    ).length;
    return { count, total: exercises[index].length };
  }

  function seriesProgress(levelNumber: number, seriesNumber: number) {
    const seriesExercises = exercises[levelNumber].slice(seriesNumber * SERIES_SIZE, (seriesNumber + 1) * SERIES_SIZE);
    const count = seriesExercises.filter(
      (exercise) => completedSet.has(exerciseKey(levelNumber, exercise)),
    ).length;
    return { count, total: seriesExercises.length };
  }

  function isSeriesComplete(levelNumber: number, seriesNumber: number) {
    const progress = seriesProgress(levelNumber, seriesNumber);
    return progress.total > 0 && progress.count === progress.total;
  }

  function showSeriesCelebration(next: ExerciseLocation | null) {
    const progress = levelProgress(levelIndex);
    stopRecording();
    setSeriesBreak({
      level: levelIndex,
      series: currentSeriesIndex,
      next,
      completedLevel: progress.count === progress.total,
    });
    setView("series");
  }

  function continueAfterSeries() {
    if (!seriesBreak) return;
    const next = seriesBreak.next;
    setSeriesBreak(null);
    if (next) {
      if (beginDueReview(next)) return;
      setView("game");
      loadWord(next.level, next.exercise, true);
      return;
    }
    if (journeyMode) {
      if (beginDueReview(null, true)) return;
      setView("finish");
    } else {
      setView("home");
    }
  }

  const hasUnfinishedAfterCurrent = exercises.some((items, li) =>
    li >= levelIndex && items.some((exercise, index) =>
      (li > levelIndex || index > exerciseIndex) && !completedSet.has(exerciseKey(li, exercise)),
    ),
  );

  if (view === "home") {
    return (
      <main className="app-shell home-view">
        <header className="home-header">
          <div className="brand-mark" aria-hidden="true">
            <span>m</span><span>o</span><span>t</span>
          </div>
          <div>
            <p className="eyebrow">L&apos;atelier de lecture</p>
            <h1>J’apprends les mots de ma dictée</h1>
            <p className="intro">Écoute le mot. Attrape ses morceaux. Assemble-le !</p>
          </div>
          <div className="header-actions">
            {installation.canInstall && <button className="install-button" type="button" onClick={installation.install}>
              <span aria-hidden="true">↓</span> Installer
            </button>}
            <button
              className={`install-button${installation.updateAvailable ? " update-ready" : ""}`}
              type="button"
              onClick={installation.update}
              disabled={installation.updating}
              aria-label={installation.updateAvailable && !installation.updating ? "Mettre à jour – nouvelle version disponible" : undefined}
            >
              <span aria-hidden="true">↻</span> {installation.updating ? "Mise à jour…" : "Mettre à jour"}
            </button>
          </div>
        </header>
        {installation.note && <p className="install-note" role="status">{installation.note}</p>}

        <div className="pack-picker">
          <label htmlFor="dictation-pack">Choisis ta dictée</label>
          <select id="dictation-pack" value={pack.id} onChange={(event) => choosePack(event.target.value)}>
            {PACKS.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </div>

        <section className="journey-card" aria-label="Parcours progressif">
          <div className="journey-illustration" aria-hidden="true">
            <span className="big-card">A</span>
            <span className="small-card">ou</span>
            <span className="spark spark-one">✦</span>
            <span className="spark spark-two">✦</span>
          </div>
          <div className="journey-copy">
            <p className="section-kicker">Parcours conseillé</p>
            <h2>{pack.title}</h2>
            <p>{firstLevelIndex === 0
              ? "Assemble les mots qui ont plusieurs syllabes, puis recompose tous les mots avec les lettres mélangées."
              : "Recompose les mots avec les lettres mélangées."}</p>
            <div className="overall-progress" aria-label={progressLabel}>
              <span style={{ width: `${(completedExerciseCount / totalExercises) * 100}%` }} />
            </div>
            <p className="progress-label">{progressLabel}</p>
            {reviewQueue.length > 0 && (
              <p className="review-count">🧠 {reviewQueue.length} {reviewQueue.length > 1 ? "mots fragiles reviendront" : "mot fragile reviendra"} plus tard</p>
            )}
          </div>
          <button className="primary-button" type="button" onClick={startJourney}>
            {completedExerciseCount === totalExercises ? "Voir ma victoire" : completedExerciseCount ? "Continuer" : "Commencer"} <span aria-hidden="true">→</span>
          </button>
        </section>

        <section className="notebook-promo" aria-labelledby="notebook-promo-title">
          <div className="notebook-stack" aria-hidden="true">
            <span><Drawing word={words[0]} /></span><span>ou</span><span><Drawing word={words[Math.min(1, words.length - 1)]} /></span>
          </div>
          <div className="notebook-promo-copy">
            <p className="section-kicker">Ma collection</p>
            <h2 id="notebook-promo-title">Mon carnet des mots</h2>
            <p>Retrouve les mots déjà rencontrés, écoute-les et observe leurs différents découpages.</p>
            <span className="notebook-promo-count">{discoveredWords} mot{discoveredWords > 1 ? "s" : ""} découvert{discoveredWords > 1 ? "s" : ""} sur {totalWords}</span>
          </div>
          <button className="secondary-button notebook-open-button" type="button" onClick={() => setView("notebook")}>
            Ouvrir mon carnet <span aria-hidden="true">→</span>
          </button>
        </section>

        <section className="sounds-promo" aria-labelledby="sounds-promo-title">
          <div className="sounds-promo-symbols" aria-hidden="true">
            {pack.sounds.slice(0, 3).map((family) => <span key={family.sound}>{family.sound}</span>)}
          </div>
          <div className="sounds-promo-copy">
            <p className="section-kicker">Pour observer et écouter</p>
            <h2 id="sounds-promo-title">Les familles de sons</h2>
            <p>Retrouve les lettres qui voyagent ensemble et écoute-les dans plusieurs mots.</p>
          </div>
          <button className="secondary-button sounds-open-button" type="button" onClick={() => setView("sounds")}>
            Explorer les sons <span aria-hidden="true">→</span>
          </button>
        </section>

        <section className="levels-section">
          <div className="section-heading">
            <div>
              {totalLevels === 2 && <p className="section-kicker">Les deux étapes</p>}
              <h2>Choisis ton tiroir</h2>
            </div>
            {firstLevelIndex === 0 && <p>Termine les syllabes pour débloquer les lettres.</p>}
          </div>

          <div className="level-grid dictation-level-grid">
            {levels.map((item, index) => {
              const seriesCount = seriesCounts[index];
              if (!seriesCount) return null;
              return (
                <button
                  className="level-card"
                  style={{ "--level-color": item.color } as React.CSSProperties}
                  type="button"
                  key={item.name}
                  onClick={() => startChosenLevel(index)}
                  disabled={index === 1 && !syllablesComplete}
                >
                  <span className="level-number">{index - firstLevelIndex + 1}</span>
                  <span className="level-main">
                    <span className="level-short">{item.shortName}</span>
                    <strong>{item.name}</strong>
                    <span>{item.description}</span>
                  </span>
                  <span className="series-strip" style={{ "--series-count": seriesCount } as React.CSSProperties} aria-label={`Progression des séries du niveau ${index - firstLevelIndex + 1}`}>
                    {Array.from({ length: seriesCount }, (_, seriesIndex) => {
                      const series = seriesProgress(index, seriesIndex);
                      return (
                        <span className={series.count === series.total ? "done" : series.count > 0 ? "started" : ""} key={seriesIndex}>
                          <i style={{ width: `${(series.count / series.total) * 100}%` }} />
                          <b>{seriesIndex + 1}</b>
                        </span>
                      );
                    })}
                  </span>
                  <span className="level-arrow" aria-hidden="true">{index === 1 && !syllablesComplete ? "🔒" : "→"}</span>
                </button>
              );
            })}
          </div>
        </section>

        <footer>
          <span>Sans chronomètre · Fonctionne aussi hors connexion une fois installé</span>
          <span>
            Voix : <a href="https://huggingface.co/rhasspy/piper-voices/tree/v1.0.0/fr/fr_FR/siwis/medium" target="_blank" rel="noreferrer">Piper · SIWIS</a>
            {" · "}<a href="credits.html">Crédits</a>
            {" · "}<button className="adult-link" type="button" onClick={() => setView("adult")}>Espace adulte</button>
          </span>
        </footer>
      </main>
    );
  }

  if (view === "notebook") {
    const filterOptions: { id: NotebookFilter; label: string; count: number }[] = [
      { id: "all", label: "Tous", count: totalWords },
      { id: "discovered", label: "Rencontrés", count: discoveredWords },
      { id: "review", label: "À revoir", count: reviewWords },
      { id: "mastered", label: "Bien acquis", count: masteredWords },
    ];

    return (
      <main className="app-shell notebook-view">
        <header className="notebook-header">
          <button className="round-button" type="button" onClick={() => { stopRecording(); setView("home"); }} aria-label="Retour à l’accueil">←</button>
          <div>
            <p className="section-kicker">Ma collection</p>
            <h1>Mon carnet des mots</h1>
            <p>Chaque mot réussi rejoint le carnet avec ses façons de le découper.</p>
          </div>
          <div className="notebook-summary" aria-label={`${discoveredWords} mots rencontrés et ${masteredWords} bien acquis`}>
            <span><strong>{discoveredWords}</strong> rencontrés</span>
            <span><strong>{masteredWords}</strong> bien acquis</span>
          </div>
        </header>

        <nav className="notebook-filters" aria-label="Filtrer le carnet">
          {filterOptions.map((option) => (
            <button
              className={notebookFilter === option.id ? "active" : ""}
              type="button"
              key={option.id}
              onClick={() => setNotebookFilter(option.id)}
              aria-pressed={notebookFilter === option.id}
            >
              {option.label} <span>{option.count}</span>
            </button>
          ))}
        </nav>

        {visibleNotebookEntries.length > 0 ? (
          <section className="notebook-grid" aria-label="Mots du carnet">
            {visibleNotebookEntries.map((entry) => {
              const state = entry.needsReview
                ? "À revoir"
                : entry.mastered
                  ? "Bien acquis"
                  : entry.discovered
                    ? entry.completedVariants > 0 ? `${entry.completedVariants}/${entry.variants.length} formes` : "Découvert"
                    : "À découvrir";
              return (
                <article
                  className={`notebook-word-card ${entry.discovered ? "unlocked" : "locked"} ${entry.needsReview ? "fragile" : ""}`}
                  style={{ "--level-color": levels[entry.mastered ? 1 : 0].color } as React.CSSProperties}
                  key={entry.word.word}
                >
                  <div className="notebook-card-top">
                    <span className="notebook-emoji" aria-hidden="true">{entry.discovered ? <Drawing word={entry.word} /> : "🔒"}</span>
                    <span className="notebook-state">{entry.needsReview && <span aria-hidden="true">🧠 </span>}{state}</span>
                  </div>
                  <h2>{entry.discovered ? entry.word.word : "Mot mystère"}</h2>
                  {entry.discovered ? (
                    <div className="notebook-variants">
                      {entry.variants.map((variant) => {
                        const variantDone = completedSet.has(variant.key);
                        return (
                          <div className={variantDone ? "done" : ""} key={variant.id}>
                            <span>{variant.label}</span>
                            <div className="notebook-piece-list">
                              {variant.slots.map((slot, index) => typeof slot === "string"
                                ? <span key={index} className="notebook-separator">{slot}</span>
                                : <button key={index} type="button" onClick={() => playRecording({ audio: variant.clips[slot] })} aria-label={`Écouter ${variant.pieces[slot]}`}>{variant.pieces[slot]}</button>)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="notebook-locked-copy">Réussis ce mot pour le révéler.</p>
                  )}
                  {entry.discovered && (
                    <div className="notebook-card-actions">
                      <button type="button" onClick={() => playRecording(entry.word)} aria-label={`Écouter le mot ${entry.word.word}`}>
                        <span aria-hidden="true">🔊</span> Écouter
                      </button>
                      {(syllablesComplete || entry.variants.length > 1) && (
                        <button type="button" onClick={() => practiceNotebookWord(entry.word)}>
                          Rejouer <span aria-hidden="true">→</span>
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        ) : (
          <section className="notebook-empty" role="status">
            <span aria-hidden="true">📖</span>
            <h2>Cette page du carnet est encore vide.</h2>
            <p>Les mots apparaîtront ici au fil des défis.</p>
            <button className="primary-button" type="button" onClick={() => setView("home")}>Retourner jouer</button>
          </section>
        )}
        {audioError && <p className="notebook-audio-error" role="status">Le son n&apos;a pas pu être lu. Essaie de nouveau.</p>}
      </main>
    );
  }

  if (view === "sounds") {
    return (
      <main className="app-shell sounds-view">
        <header className="resource-header">
          <button className="round-button" type="button" onClick={() => { stopRecording(); setView("home"); }} aria-label="Retour à l’accueil">←</button>
          <div>
            <p className="section-kicker">Observer · écouter · comparer</p>
            <h1>Les familles de sons</h1>
            <p>Les lettres colorées se retrouvent dans plusieurs mots. Touche un mot pour l&apos;écouter.</p>
          </div>
        </header>

        <section className="sound-family-grid" aria-label="Familles de sons écrits">
          {pack.sounds.map((family) => {
            const familyWords = family.wordIds.flatMap((id) => {
              const word = wordsById.get(id);
              if (!word) return [];
              const entry = notebookEntries.find((item) => item.word === word);
              return [{ word, discovered: entry?.discovered ?? false }];
            });
            const encountered = familyWords.filter((item) => item.discovered).length;
            return (
              <article
                className="sound-family-card"
                style={{ "--sound-color": family.color } as React.CSSProperties}
                key={family.sound}
              >
                <div className="sound-family-heading">
                  <span className="sound-family-symbol">{family.sound}</span>
                  <div>
                    <h2>Le son écrit « {family.sound} »</h2>
                    <p>{familyWords.length > 0 && `comme dans « ${familyWords[0].word.word} »`}</p>
                  </div>
                </div>
                <div className="sound-word-list">
                  {familyWords.map(({ word }) => (
                    <button type="button" key={word.word} onClick={() => playRecording(word)} aria-label={`Écouter le mot ${word.word}`}>
                      <span aria-hidden="true"><Drawing word={word} /></span>
                      <strong>{word.word}</strong>
                      <span className="sound-listen-icon" aria-hidden="true">🔊</span>
                    </button>
                  ))}
                </div>
                <p className="sound-family-progress">{encountered} mot{encountered > 1 ? "s" : ""} déjà rencontré{encountered > 1 ? "s" : ""} sur {familyWords.length}</p>
              </article>
            );
          })}
        </section>
        {audioError && <p className="notebook-audio-error" role="status">Le son n&apos;a pas pu être lu. Essaie de nouveau.</p>}
      </main>
    );
  }

  if (view === "adult") {
    return (
      <main className="app-shell adult-view">
        <header className="resource-header adult-header">
          <button className="round-button" type="button" onClick={() => { setAdultResetArmed(false); setView("home"); }} aria-label="Retour à l’accueil">←</button>
          <div>
            <p className="section-kicker">Réglages et suivi</p>
            <h1>Espace adulte</h1>
            <p>Les réglages s&apos;appliquent dès le prochain mot et restent mémorisés sur cet appareil.</p>
          </div>
        </header>

        <div className="adult-layout">
          <section className="adult-panel" aria-labelledby="adult-progress-title">
            <div className="adult-panel-heading">
              <div>
                <p className="section-kicker">Progression</p>
                <h2 id="adult-progress-title">Vue d&apos;ensemble</h2>
              </div>
              <strong className="adult-total">{completedExerciseCount}<span>/{totalExercises}</span></strong>
            </div>
            <div className="adult-stats">
              <span><strong>{discoveredWords}</strong> mots rencontrés</span>
              <span><strong>{masteredWords}</strong> bien acquis</span>
              <span><strong>{reviewWords}</strong> à revoir</span>
            </div>
            <div className="adult-levels">
              {levels.map((item, index) => {
                const progress = levelProgress(index);
                if (!progress.total) return null;
                return (
                  <div key={item.name}>
                    <span>{index - firstLevelIndex + 1}. {item.shortName}</span>
                    <span className="adult-level-bar"><i style={{ width: `${(progress.count / progress.total) * 100}%`, background: item.color }} /></span>
                    <strong>{progress.count}/{progress.total}</strong>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="adult-panel" aria-labelledby="adult-settings-title">
            <div className="adult-panel-heading">
              <div>
                <p className="section-kicker">Aides de jeu</p>
                <h2 id="adult-settings-title">Régler la difficulté</h2>
              </div>
            </div>
            <div className="setting-list">
              <div className="setting-row">
                <div>
                  <strong>Mélanger les cartes</strong>
                  <p>Désactivé, les cartes sont proposées dans l&apos;ordre du mot.</p>
                </div>
                <button
                  className={`setting-switch ${shuffleCards ? "on" : ""}`}
                  type="button"
                  role="switch"
                  aria-checked={shuffleCards}
                  aria-label="Mélanger les cartes"
                  onClick={() => saveSettings(!shuffleCards, showSlotSizes)}
                ><span /></button>
              </div>
              <div className="setting-row">
                <div>
                  <strong>Montrer la taille des cartes</strong>
                  <p>Désactivé, toutes les cases vides ont la même largeur et ne donnent plus d&apos;indice sur l&apos;ordre.</p>
                </div>
                <button
                  className={`setting-switch ${showSlotSizes ? "on" : ""}`}
                  type="button"
                  role="switch"
                  aria-checked={showSlotSizes}
                  aria-label="Montrer la taille des cartes dans les emplacements"
                  onClick={() => saveSettings(shuffleCards, !showSlotSizes)}
                ><span /></button>
              </div>
            </div>
          </section>

          <section className="adult-panel adult-data-panel" aria-labelledby="adult-data-title">
            <div>
              <p className="section-kicker">Données locales</p>
              <h2 id="adult-data-title">Recommencer à zéro</h2>
              <p>La progression de chaque dictée et les mots à revoir sont enregistrés dans ce navigateur.</p>
            </div>
            <button className={`reset-progress-button ${adultResetArmed ? "armed" : ""}`} type="button" onClick={clearAllProgress}>
              {adultResetArmed ? "Confirmer l’effacement" : "Effacer la progression de cette dictée"}
            </button>
            {adultResetArmed && <p className="reset-warning" role="alert">Cette action est irréversible. Touche une seconde fois pour confirmer.</p>}
          </section>
        </div>
      </main>
    );
  }

  if (view === "series" && seriesBreak) {
    const celebratedLevel = levels[seriesBreak.level];
    const celebratedWords = exercises[seriesBreak.level].slice(
      seriesBreak.series * SERIES_SIZE,
      (seriesBreak.series + 1) * SERIES_SIZE,
    );
    const nextSeries = seriesBreak.next
      ? exerciseSeriesIndex(seriesBreak.next.exercise)
      : null;
    const nextLabel = !seriesBreak.next
      ? journeyMode ? "Voir ma grande victoire" : "Retour aux niveaux"
      : seriesBreak.next.level !== seriesBreak.level
        ? "Découvrir le niveau suivant"
        : `Commencer la série ${(nextSeries ?? seriesBreak.series) + 1}`;
    return (
      <main className="series-shell" style={{ "--level-color": celebratedLevel.color } as React.CSSProperties}>
        <section className="series-card" aria-labelledby="series-title">
          <div className="series-confetti" aria-hidden="true">✦ ● ★ ▲ ✦</div>
          <span className="series-medal" aria-hidden="true">🏅</span>
          <p className="section-kicker">Série {seriesBreak.series + 1} sur {seriesCounts[seriesBreak.level]}</p>
          <h1 id="series-title">{celebratedWords.length === 6 ? "Six mots dans ta collection !" : "Série terminée !"}</h1>
          <p>{seriesBreak.completedLevel ? `Le niveau « ${celebratedLevel.name} » est terminé.` : "Une petite pause, puis une nouvelle série t’attend."}</p>
          <div className="series-word-row" aria-label="Mots de la série terminée">
            {celebratedWords.map((word) => (
              <span key={word.word}><i aria-hidden="true"><Drawing word={word} /></i><strong>{word.word}</strong></span>
            ))}
          </div>
          <div className="series-actions">
            <button className="primary-button" type="button" onClick={continueAfterSeries}>
              {nextLabel} <span aria-hidden="true">→</span>
            </button>
            {seriesBreak.next && (
              <button className="secondary-button" type="button" onClick={() => { setSeriesBreak(null); setView("home"); }}>
                Faire une pause
              </button>
            )}
          </div>
        </section>
      </main>
    );
  }

  if (view === "finish") {
    return (
      <main className="finish-shell">
        <section className="finish-card" aria-labelledby="finish-title">
          <div className="finish-rays" aria-hidden="true">✦ <span>●</span> ✦ <span>▲</span> ✦</div>
          <div className="finish-crown" aria-hidden="true">👑</div>
          <p className="section-kicker">Aventure terminée</p>
          <h1 id="finish-title">Bravo, tu as préparé ta dictée !</h1>
          <p>Tu as réussi les {totalExercises} défis de « {pack.title} ».</p>
          <div className="finish-stats">
            <span><strong>{totalExercises}</strong> défis</span>
            <span><strong>{totalLevels}</strong> {totalLevels === 1 ? "niveau" : "niveaux"}</span>
            <span><strong>{totalWords}</strong> mots</span>
          </div>
          <div className="finish-actions">
            {reviewQueue.length > 0 && (
              <button className="primary-button" type="button" onClick={reviewFragileWord}>
                Réviser un mot fragile ({reviewQueue.length}) <span aria-hidden="true">🧠</span>
              </button>
            )}
            <button className={reviewQueue.length > 0 ? "secondary-button" : "primary-button"} type="button" onClick={replayJourney}>
              Rejouer depuis le début <span aria-hidden="true">↻</span>
            </button>
            <button className="secondary-button" type="button" onClick={() => setView("home")}>
              Choisir un niveau
            </button>
            <button className="secondary-button" type="button" onClick={() => setView("notebook")}>
              Voir mon carnet
            </button>
          </div>
        </section>
      </main>
    );
  }

  const dragPiece = dragPoint ? deck.find((piece) => piece.id === dragPoint.id) : null;

  return (
    <main className="game-shell" style={{ "--level-color": level.color } as React.CSSProperties}>
      <header className="game-header">
        <button className="round-button back-button" type="button" onClick={() => { stopRecording(); if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current); setSupportReturn(null); setReviewMode(false); setReviewReturn(null); setFinishAfterReview(false); setView("home"); }} aria-label="Retour aux niveaux">←</button>
        <div className="game-level">
          <span>{reviewMode ? "Révision" : `Niveau ${levelIndex - firstLevelIndex + 1} · Série ${currentSeriesIndex + 1}/${seriesCounts[levelIndex]}`} · {currentWord.label}</span>
          <strong>{level.name}</strong>
        </div>
        <div className="word-dots" aria-label={`Série ${currentSeriesIndex + 1}, défi ${currentSeriesPosition + 1} sur ${currentSeriesExerciseIndexes.length}`}>
          {currentSeriesExerciseIndexes.map((index) => {
            const exercise = levelExercises[index];
            return (
              <span key={`${exercise.word}:${exercise.id}`} className={index === exerciseIndex ? "active" : completedSet.has(exerciseKey(levelIndex, exercise)) ? "done" : ""} />
            );
          })}
        </div>
      </header>

      <section className={`workbench ${feedback} ${showSlotSizes ? "sized-slots" : "uniform-slots"} ${currentWord.pieces.length >= 8 ? "many-pieces" : ""} piece-count-${currentWord.pieces.length} ${currentWord.slots.length > 8 ? "long-entry" : ""}`}>
        <div className="listen-panel">
          <p>Qu’entends-tu ?</p>
          <button className="listen-button" type="button" onClick={() => playRecording(currentWord)} aria-label="Réécouter le mot">
            <span className="sound-rings" aria-hidden="true"><i /><i /><i /></span>
            <span className="speaker" aria-hidden="true">🔊</span>
          </button>
          <strong>Appuie pour réécouter</strong>
          {audioError && <span className="audio-error" role="status">Le son n&apos;a pas pu être lu. Réessaie en touchant le haut-parleur.</span>}
        </div>

        <div className="assembly-panel">
          <div className="instruction-row">
            <div>
              <span className="step-number">1</span>
              <p><strong>Fabrique le mot</strong><br /><span className="variant-label">{currentWord.label}</span> · Touche ou glisse les cartes dans l&apos;ordre.</p>
            </div>
            {placedCount > 0 && feedback === "idle" && (
              <button className="clear-button" type="button" onClick={() => setPlaced(Array(currentWord.pieces.length).fill(null))}>Recommencer</button>
            )}
          </div>

          {supportReturn && (
            <div className="support-banner" role="status">
              <span aria-hidden="true">🌱</span>
              Un petit entraînement en {currentWord.label.toLowerCase()}, puis tu retrouveras le défi en {returnExercise?.label.toLowerCase()}.
            </div>
          )}
          {reviewMode && !supportReturn && (
            <div className="review-banner" role="status">
              <span aria-hidden="true">🧠</span>
              Ce mot revient après quelques défis pour aider ta mémoire.
            </div>
          )}

          <div
            className="drop-zone"
            ref={dropZoneRef}
            data-dropzone="true"
            aria-label="Mot en cours de construction"
            style={{ "--piece-count": currentWord.pieces.length } as React.CSSProperties}
          >
            {currentWord.slots.map((slot, index) => {
              if (typeof slot === "string") {
                return <span className="word-separator" aria-hidden="true" key={index}>{slot === " " ? "\u00a0" : slot}</span>;
              }
              const expectedPiece = currentWord.pieces[slot];
              const pieceId = placed[slot];
              const piece = deck.find((candidate) => candidate.id === pieceId);
              return (
                <button
                  type="button"
                  className={`word-slot ${piece ? "filled" : ""}`}
                  key={index}
                  onClick={() => piece && removePiece(slot)}
                  aria-label={piece ? `${piece.text}, retirer cette carte` : `Emplacement ${slot + 1}`}
                  disabled={!piece || feedback === "success"}
                >
                  {showSlotSizes && <span className="slot-size-guide" aria-hidden="true">{expectedPiece}</span>}
                  <span className="slot-text">{piece?.text}</span>
                </button>
              );
            })}
          </div>

          <div className="feedback-line" aria-live="polite">
            {feedback === "oops" && <span>Presque ! On réessaie…</span>}
            {feedback === "success" && <span>Bravo, le mot est fabriqué !</span>}
          </div>

          {!supportReturn && feedback === "idle" && mistakeCount >= 2 && supportExerciseIndex !== -1 && (
            <div className="adaptive-help">
              <span>On peut d&apos;abord revoir ce mot plus simplement.</span>
              <button type="button" onClick={trySimplerVersion}>
                Essayer en {exercises[0][supportExerciseIndex].label.toLowerCase()}
              </button>
            </div>
          )}

          <div className="card-tray-wrap">
            <div className="tray-label"><span className="step-number">2</span> Tes cartes</div>
            <div className="card-tray">
              {remaining.map((piece) => (
                <button
                  type="button"
                  className={`letter-card ${dragPoint?.id === piece.id ? "dragging" : ""} ${hintPieceText === piece.text && feedback === "idle" ? "hinted" : ""}`}
                  key={piece.id}
                  onClick={() => {
                    if (!suppressClickRef.current) placePiece(piece.id);
                  }}
                  onPointerDown={(event) => onPointerDown(event, piece.id)}
                  onPointerMove={(event) => onPointerMove(event, piece.id)}
                  onPointerUp={(event) => onPointerUp(event, piece.id)}
                  onPointerCancel={() => {
                    dragStartRef.current = null;
                    setDragPoint(null);
                  }}
                  aria-label={`Carte ${piece.text}${hintPieceText === piece.text ? ", carte conseillée" : ""}`}
                >
                  {piece.text}
                </button>
              ))}
              {!remaining.length && feedback !== "success" && <span className="tray-empty">Vérification…</span>}
            </div>
          </div>
        </div>

        {feedback === "success" && (
          <div className="success-card" role="dialog" aria-label="Mot réussi">
            <div className="confetti" aria-hidden="true">✦ <span>●</span> ✦ <span>▲</span></div>
            <span className="success-emoji" aria-hidden="true"><Drawing word={currentWord} /></span>
            <p>Tu as fabriqué</p>
            <h2 className={currentWord.word.length >= 16 ? "long-word" : ""}>{currentWord.word}</h2>
            <span className="success-variant">{reviewMode ? `Révision · ${currentWord.label}` : currentWord.label}</span>
            <button className="primary-button next-button" type="button" onClick={goNext}>
              {supportReturn
                ? `Réessayer en ${returnExercise?.label.toLowerCase()}`
                : reviewMode
                  ? finishAfterReview ? "Retour à ma victoire" : "Continuer l’aventure"
                  : isSeriesComplete(levelIndex, currentSeriesIndex)
                    ? "Célébrer ma série"
                    : journeyMode && !hasUnfinishedAfterCurrent ? "Voir ma victoire" : "Défi suivant"} <span aria-hidden="true">→</span>
            </button>
          </div>
        )}
      </section>

      <p className="game-tip">Astuce : touche une carte déjà posée pour la retirer.</p>

      {dragPoint && dragPiece && (
        <div className="drag-ghost" style={{ left: dragPoint.x, top: dragPoint.y }} aria-hidden="true">
          {dragPiece.text}
        </div>
      )}
    </main>
  );
}
