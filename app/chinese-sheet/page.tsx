'use client';

import { useState, useEffect, useRef } from 'react';

// Type definitions
interface DictEntry {
  simplified: string;
  traditional: string;
  pinyin: string[];
  definitions: Record<string, string>;
}

interface CharacterData {
  strokes: string[];
  medians: number[][][];
}

interface ProcessedEntry {
  word: string;
  meaning: string;
  pinyin: string;
  pinyinNumeric: string;
  characters: {
    char: string;
    meaning?: string;
    pinyin: string;
    pinyinNumeric: string;
  }[];
}

// Utility functions
function toneMarkSyllable(s: string): string {
  let tone = 0;
  const last = s.slice(-1);
  if (last >= '0' && last <= '5') {
    tone = parseInt(last, 10);
  }
  let base = tone ? s.slice(0, -1) : s;
  base = base.toLowerCase().split('v').join('ü').split('u:').join('ü');
  if (tone === 0 || tone === 5) return base;
  const maps: Record<string, string[]> = {
    a: ['ā', 'á', 'ǎ', 'à'],
    e: ['ē', 'é', 'ě', 'è'],
    i: ['ī', 'í', 'ǐ', 'ì'],
    o: ['ō', 'ó', 'ǒ', 'ò'],
    u: ['ū', 'ú', 'ǔ', 'ù'],
    ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
  };
  function pickVowel(syl: string): string | null {
    if (syl.indexOf('a') !== -1) return 'a';
    if (syl.indexOf('e') !== -1) return 'e';
    if (syl.indexOf('ou') !== -1) return 'o';
    const v = ['a', 'e', 'o', 'i', 'u', 'ü'];
    for (let i = 0; i < syl.length; i++) {
      if (v.indexOf(syl[i]) !== -1) return syl[i];
    }
    return null;
  }
  const v = pickVowel(base);
  if (!v) return base;
  const rep = maps[v][tone - 1];
  let used = false;
  let out = '';
  for (let i = 0; i < base.length; i++) {
    const ch = base[i];
    if (!used && ch === v) {
      out += rep;
      used = true;
    } else {
      out += ch;
    }
  }
  return out;
}

function toToneMarks(p: string): string {
  const parts = p.trim().split(' ').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    parts[i] = toneMarkSyllable(parts[i]);
  }
  return parts.join(' ');
}

function compactDefs(s: string): string {
  const parts = s.split(';').map((x) => x.trim()).filter(Boolean);
  const uniq: string[] = [];
  for (const x of parts) {
    if (uniq.indexOf(x) === -1) uniq.push(x);
  }
  return uniq.slice(0, 3).join('; ');
}

// Cache for dictionary and stroke data
const dictCache: Record<string, DictEntry> = {};
const strokeCache: Record<string, CharacterData> = {};

async function fetchDictEntry(word: string): Promise<DictEntry | null> {
  if (dictCache[word]) return dictCache[word];
  try {
    const encoded = encodeURIComponent(word);
    const url = `https://cdn.jsdelivr.net/gh/krmanik/cedict-json/v2/${encoded}.json`;
    const response = await fetch(url);
    if (!response.ok) return null;
    const data = await response.json();
    dictCache[word] = data;
    return data;
  } catch {
    return null;
  }
}

async function loadCharacterData(char: string): Promise<CharacterData | null> {
  if (strokeCache[char]) return strokeCache[char];
  try {
    // @ts-expect-error - HanziWriter is loaded via script tag
    const data = await HanziWriter.loadCharacterData(char);
    strokeCache[char] = data;
    return data;
  } catch {
    return null;
  }
}

export default function ChineseSheetPage() {
  const [input, setInput] = useState('我\n你好\n学习\n汉字');
  const [entries, setEntries] = useState<ProcessedEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState({
    fontSize: 14,
    glyphSize: 56,
    thumbSize: 80,
    thumbGap: 8,
    showGrid: true,
  });
  const sheetRef = useRef<HTMLDivElement>(null);

  const processInput = async () => {
    setLoading(true);
    setError('');
    const words = input.split(/[\n,，]/).map((w) => w.trim()).filter(Boolean);
    const processed: ProcessedEntry[] = [];
    const errors: string[] = [];

    for (const word of words) {
      const entry = await fetchDictEntry(word);
      if (!entry) {
        errors.push(`Failed to fetch dictionary entry for: ${word}`);
        continue;
      }

      const firstPinyin = entry.pinyin[0] || '';
      const definition = entry.definitions[firstPinyin] || '';
      const meaning = compactDefs(definition);
      const pinyinMarked = toToneMarks(firstPinyin);

      const characters: ProcessedEntry['characters'] = [];
      const chars = word.split('');
      
      for (const char of chars) {
        const charEntry = await fetchDictEntry(char);
        if (!charEntry) {
          errors.push(`Failed to fetch character data for: ${char}`);
          continue;
        }
        const charPinyin = charEntry?.pinyin[0] || '';
        const charDef = charEntry?.definitions[charPinyin] || '';
        const charMeaning = compactDefs(charDef);
        
        characters.push({
          char,
          meaning: chars.length === 1 ? charMeaning : undefined,
          pinyin: toToneMarks(charPinyin),
          pinyinNumeric: charPinyin,
        });
      }

      if (characters.length > 0) {
        processed.push({
          word,
          meaning,
          pinyin: pinyinMarked,
          pinyinNumeric: firstPinyin,
          characters,
        });
      }
    }

    if (errors.length > 0) {
      setError(errors.join('; '));
    }
    setEntries(processed);
    setLoading(false);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;600&display=swap');
        
        body, * {
          font-family: 'Noto Sans SC', sans-serif !important;
        }

        @page {
          size: A4 portrait;
          margin: 10mm;
        }

        @media print {
          .no-print {
            display: none !important;
          }
          
          .print-sheet {
            width: 100%;
            padding: 0;
          }
          
          body {
            margin: 0;
            padding: 0;
            background: white;
          }
          
          .phrase-block {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }

        @media screen {
          .print-sheet {
            max-width: 210mm;
            margin: 0 auto;
            padding: 20px;
            background: white;
          }
        }
      `}</style>

      <div className="min-h-screen bg-gray-100">
        {/* Input UI - hidden when printing */}
        <div className="no-print bg-white p-8 border-b border-gray-300 shadow-sm">
          <h1 className="text-3xl font-semibold mb-4">Chinese Reference Sheet Generator</h1>
          <p className="text-gray-600 mb-6 text-sm">
            Create a printable A4 reference sheet with Chinese characters, stroke order, meanings, and pinyin.
            Perfect for learning and practice!
          </p>
          
          <div className="mb-6 p-4 bg-blue-50 rounded border border-blue-200">
            <h2 className="font-semibold mb-2 text-sm">How to use:</h2>
            <ol className="text-xs text-gray-700 space-y-1 list-decimal list-inside">
              <li>Enter Chinese characters or words (one per line or comma-separated)</li>
              <li>Click &quot;Generate Sheet&quot; to create the reference sheet</li>
              <li>Adjust settings if needed (font size, glyph size, etc.)</li>
              <li>Click &quot;Print / Save as PDF&quot; to print or save the sheet</li>
            </ol>
            <p className="mt-2 text-xs text-gray-600">
              <strong>Note:</strong> Standalone characters show individual meanings; multi-character phrases show only the phrase meaning.
              Stroke order is displayed in black & white: solid lines for previous strokes, dashed lines for the current stroke.
            </p>
          </div>
          
          <div className="mb-6">
            <label className="block mb-2 font-medium">
              Enter Chinese words/phrases (one per line or comma-separated):
            </label>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="w-full h-32 p-3 border border-gray-300 rounded"
              placeholder="我&#10;你好&#10;学习"
            />
          </div>

          <div className="mb-6 grid grid-cols-5 gap-4">
            <div>
              <label className="block text-sm mb-1">Font Size (pt)</label>
              <input
                type="number"
                value={settings.fontSize}
                onChange={(e) => setSettings({ ...settings, fontSize: parseInt(e.target.value) || 14 })}
                className="w-full p-2 border border-gray-300 rounded"
                min="10"
                max="20"
              />
            </div>
            <div>
              <label className="block text-sm mb-1">Glyph Size (pt)</label>
              <input
                type="number"
                value={settings.glyphSize}
                onChange={(e) => setSettings({ ...settings, glyphSize: parseInt(e.target.value) || 56 })}
                className="w-full p-2 border border-gray-300 rounded"
                min="40"
                max="80"
              />
            </div>
            <div>
              <label className="block text-sm mb-1">Thumb Size (px)</label>
              <input
                type="number"
                value={settings.thumbSize}
                onChange={(e) => setSettings({ ...settings, thumbSize: parseInt(e.target.value) || 80 })}
                className="w-full p-2 border border-gray-300 rounded"
                min="60"
                max="120"
              />
            </div>
            <div>
              <label className="block text-sm mb-1">Thumb Gap (px)</label>
              <input
                type="number"
                value={settings.thumbGap}
                onChange={(e) => setSettings({ ...settings, thumbGap: parseInt(e.target.value) || 8 })}
                className="w-full p-2 border border-gray-300 rounded"
                min="4"
                max="20"
              />
            </div>
            <div>
              <label className="block text-sm mb-1">Background Grid</label>
              <input
                type="checkbox"
                checked={settings.showGrid}
                onChange={(e) => setSettings({ ...settings, showGrid: e.target.checked })}
                className="mt-3"
              />
            </div>
          </div>

          <div className="flex gap-4">
            <button
              onClick={processInput}
              disabled={loading}
              className="px-6 py-2 bg-black text-white rounded hover:bg-gray-800 disabled:bg-gray-400"
            >
              {loading ? 'Processing...' : 'Generate Sheet'}
            </button>
            <button
              onClick={handlePrint}
              disabled={entries.length === 0}
              className="px-6 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-gray-400"
            >
              Print / Save as PDF
            </button>
          </div>

          {error && <div className="mt-4 p-3 bg-red-100 text-red-700 rounded">{error}</div>}
        </div>

        {/* Print Sheet */}
        <div ref={sheetRef} className="print-sheet">
          {entries.map((entry, idx) => (
            <PhraseBlock key={idx} entry={entry} settings={settings} />
          ))}
        </div>
      </div>
    </>
  );
}

interface PhraseBlockProps {
  entry: ProcessedEntry;
  settings: {
    fontSize: number;
    glyphSize: number;
    thumbSize: number;
    thumbGap: number;
    showGrid: boolean;
  };
}

function PhraseBlock({ entry, settings }: PhraseBlockProps) {
  const isStandalone = entry.characters.length === 1;

  return (
    <div className="phrase-block mb-6" style={{ fontSize: `${settings.fontSize}pt` }}>
      <div className="flex gap-4 items-start">
        {/* Left Info Panel */}
        <div
          className="info-panel p-3 flex-shrink-0"
          style={{
            border: '3px solid #000',
            minWidth: '200px',
            maxWidth: '250px',
          }}
        >
          <div className="phrase-meaning font-semibold mb-1" style={{ fontSize: '1.1em' }}>
            {entry.meaning}
          </div>
          <div className="phrase-pinyin" style={{ color: '#374151', fontSize: '0.95em' }}>
            {entry.pinyin}
          </div>
        </div>

        {/* Character Lines */}
        <div className="flex-1">
          {entry.characters.map((char, idx) => (
            <CharacterLine
              key={idx}
              char={char}
              isStandalone={isStandalone}
              settings={settings}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

interface CharacterLineProps {
  char: ProcessedEntry['characters'][0];
  isStandalone: boolean;
  settings: {
    fontSize: number;
    glyphSize: number;
    thumbSize: number;
    thumbGap: number;
    showGrid: boolean;
  };
}

function CharacterLine({ char, isStandalone, settings }: CharacterLineProps) {
  return (
    <div className="char-line flex gap-4 items-start mb-4">
      {isStandalone && char.meaning && (
        <div
          className="char-meaning flex-shrink-0"
          style={{
            maxWidth: '150px',
            fontSize: '0.85em',
            color: '#6b7280',
            lineHeight: '1.3',
          }}
        >
          {char.meaning}
        </div>
      )}
      
      <div
        className="char-glyph font-bold flex items-center justify-center flex-shrink-0"
        style={{
          fontSize: `${settings.glyphSize}pt`,
          width: `${settings.glyphSize * 1.2}px`,
          height: `${settings.glyphSize * 1.2}px`,
          border: '1px solid #d1d5db',
          backgroundImage: settings.showGrid
            ? 'linear-gradient(to right, #e5e7eb 1px, transparent 1px), linear-gradient(to bottom, #e5e7eb 1px, transparent 1px)'
            : 'none',
          backgroundSize: settings.showGrid ? '10px 10px' : 'auto',
        }}
      >
        {char.char}
      </div>

      <div className="stroke-order flex flex-wrap gap-2 flex-1">
        <StrokeFrames char={char.char} size={settings.thumbSize} />
      </div>
    </div>
  );
}

interface StrokeFramesProps {
  char: string;
  size: number;
}

function StrokeFrames({ char, size }: StrokeFramesProps) {
  const [frames, setFrames] = useState<string[]>([]);

  useEffect(() => {
    loadCharacterData(char).then((data) => {
      if (!data) return;
      const svgFrames: string[] = [];
      
      for (let i = 0; i < data.strokes.length; i++) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', size.toString());
        svg.setAttribute('height', size.toString());
        svg.setAttribute('viewBox', '0 0 1024 1024');
        
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        // Scale the strokes to fit in the viewBox
        // HanziWriter uses 0-1024 coordinate system
        g.setAttribute('transform', 'scale(1, 1)');
        
        // Draw previous strokes (solid black)
        for (let j = 0; j < i; j++) {
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', data.strokes[j]);
          path.setAttribute('fill', '#000');
          g.appendChild(path);
        }
        
        // Draw current stroke (dashed black, thicker)
        const currentPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        currentPath.setAttribute('d', data.strokes[i]);
        currentPath.setAttribute('fill', 'none');
        currentPath.setAttribute('stroke', '#000');
        currentPath.setAttribute('stroke-width', '50');
        currentPath.setAttribute('stroke-dasharray', '80 60');
        currentPath.setAttribute('stroke-linecap', 'round');
        currentPath.setAttribute('stroke-linejoin', 'round');
        g.appendChild(currentPath);
        
        svg.appendChild(g);
        svgFrames.push(svg.outerHTML);
      }
      
      setFrames(svgFrames);
    });
  }, [char, size]);

  return (
    <>
      {frames.map((frame, idx) => (
        <div
          key={idx}
          className="stroke-thumb"
          style={{
            width: size,
            height: size,
            border: '1px solid #9ca3af',
            display: 'inline-block',
          }}
          dangerouslySetInnerHTML={{ __html: frame }}
        />
      ))}
    </>
  );
}
