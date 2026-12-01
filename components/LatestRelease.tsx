'use client';

import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import EmptyState from './EmptyState';
import { useAudio } from '@/lib/audioContext';
import { FileTextIcon, GlobeIcon, MusicNoteIcon, PauseIcon, PlayIcon } from './icons';
interface Song {
    id: string;
    title: string;
    description?: string | null;
    file_url: string;
    cover_url: string;
    distribution_links?: string | null;
    publisher_link?: string | null;
}
interface LatestReleaseProps {
    song: Song | null;
}
export default function LatestRelease({ song }: LatestReleaseProps) {
    const { currentSong, isPlaying, play, syncPlaying } = useAudio();
    const isCurrentPlaying = song ? currentSong?.id === song.id && isPlaying : false;

    if (!song) {
        return (
            <section id="latest-release" className="section release-section">
                {/* Section background image — keeps the section art-directed
                    even when no track has been published yet */}
                <div className="release-bg-section" aria-hidden="true" />
                <div className="release-bg-overlay release-bg-overlay--empty" aria-hidden="true" />
                <div className="container release-empty-container">
                    <div className="section-badge">Latest Drop</div>
                    <EmptyState
                        icon={<MusicNoteIcon size={56} />}
                        title="Nothing here yet"
                        description="The first track hasn't gone live. Check back soon."
                    />
                </div>
                <style jsx>{`
                    /* Background layers must be styled inside this branch —
                       styled-jsx scopes per return block. */
                    .release-bg-section {
                        position: absolute;
                        inset: -60px;
                        background-image: url('/images/latestdrop section.webp');
                        background-size: cover;
                        background-position: center;
                        filter: blur(4px) saturate(1.1) brightness(0.75);
                        opacity: 1;
                        pointer-events: none;
                        z-index: 0;
                    }

                    .release-bg-overlay {
                        position: absolute;
                        inset: 0;
                        z-index: 1;
                        pointer-events: none;
                    }

                    .release-empty-container {
                        position: relative;
                        z-index: 10;
                    }

                    /* Scrim for the empty state: lighter than before so the
                       record-sleeve art reads through, still dark enough for
                       AA text contrast */
                    .release-bg-overlay--empty {
                        background:
                            radial-gradient(ellipse 70% 60% at 50% 50%, rgba(10,10,11,0.45) 0%, rgba(10,10,11,0.25) 60%, transparent 100%),
                            linear-gradient(180deg,
                                rgba(10,10,11,0.55) 0%,
                                rgba(10,10,11,0.3) 45%,
                                rgba(10,10,11,0.6) 100%
                            );
                    }
                `}</style>
            </section>
        );
    }
    let links: { spotify?: string; apple?: string; distro?: string; publisher?: string } = {};
    if (typeof song.distribution_links === 'string' && song.distribution_links) {
        try { links = JSON.parse(song.distribution_links); } catch { }
    }
    return (
        <section id="latest-release" className="section release-section">            {/* Section background image */}
            <div className="release-bg-section" aria-hidden="true" />
            {/* Massive blurred background of the cover art */}
            <div 
                className="release-bg-blur" 
                style={{ backgroundImage: `url(${song.cover_url})` }} 
                aria-hidden="true" 
            />
            {/* Ambient overlay to ensure text remains readable */}
            <div className="release-bg-overlay" aria-hidden="true" />
            <div className="container" style={{ position: 'relative', zIndex: 10 }}>                <div className="section-badge">Latest Drop</div>
                <div className="release-grid">
                    {/* Cover Art Container */}
                    <motion.div
                        initial={{ opacity: 0, x: -30 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.8 }}
                        className="cover-container"
                    >
                        <div className={`cover-wrapper ${isPlaying ? 'is-playing' : ''}`}>
                            <Image
                                src={song.cover_url}
                                alt={`${song.title} cover art`}
                                fill
                                style={{ objectFit: 'cover' }}
                                sizes="(max-width: 768px) 100vw, 35vw"
                            />
                            {/* Overlay shimmer */}
                            <div className="cover-shimmer" aria-hidden="true" />
                            
                            {/* Visualizer bars overlay (pure CSS animation — no re-renders) */}
                            <AnimatePresence>
                                {isPlaying && (
                                    <motion.div
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        className="visualizer-overlay"
                                        aria-hidden="true"
                                    >
                                        {[0, 1, 2, 3, 4].map((i) => (
                                            <div
                                                key={i}
                                                className="visualizer-bar"
                                                style={{ animationDelay: `${i * 0.12}s` }}
                                            />
                                        ))}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </motion.div>
                    {/* Song Info */}
                    <motion.div
                        initial={{ opacity: 0, x: 30 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.8, delay: 0.2 }}
                        className="info-container"
                    >
                        <p className="release-status">Now Available</p>
                        <h2 className="section-title release-title">{song.title}</h2>

                        {song.description && (
                            <p className="release-description">{song.description}</p>
                        )}

                        {/* Audio Player */}
                        <div className="player-container">
                            <p className="player-label">
                                <span
                                    className="player-state-icon"
                                    aria-hidden="true"
                                    style={{ display: 'inline-flex', alignItems: 'center', verticalAlign: '-2px', marginRight: 6 }}
                                >
                                    {isCurrentPlaying ? <PlayIcon size={12} /> : <PauseIcon size={12} />}
                                </span>{' '}
                                {isCurrentPlaying ? 'Now Playing' : 'Stream Preview'}
                            </p>
                            <div className="audio-wrapper">
                                <audio
                                    controls
                                    src={song.file_url}
                                    preload="metadata"
                                    onPlay={(e) => play(song, e.currentTarget)}
                                    onPause={() => syncPlaying(false)}
                                    onEnded={() => syncPlaying(false)}
                                    className="custom-audio"
                                    aria-label={`Preview of ${song.title}`}
                                />
                            </div>
                        </div>

                        {/* Distribution Links */}
                        <div className="links-container">
                            <p className="links-label">Stream & Download</p>
                            <div className="links-grid">
                                {links.spotify && (
                                    <a href={links.spotify} target="_blank" rel="noopener noreferrer" className="btn-badge glass-button link-btn">
                                        <SpotifyIcon /> Spotify
                                    </a>
                                )}
                                {links.apple && (
                                    <a href={links.apple} target="_blank" rel="noopener noreferrer" className="btn-badge glass-button link-btn">
                                        <AppleIcon /> Apple Music
                                    </a>
                                )}
                                {links.distro && (
                                    <a href={links.distro} target="_blank" rel="noopener noreferrer" className="btn-badge glass-button link-btn">
                                        <GlobeIcon size={20} style={{ marginRight: '8px' }} /> Distribution
                                    </a>
                                )}
                                {(links.publisher || song.publisher_link) && (
                                    <a href={links.publisher || song.publisher_link || '#'} target="_blank" rel="noopener noreferrer" className="btn-badge glass-button link-btn">
                                        <FileTextIcon size={20} style={{ marginRight: '8px' }} /> Publisher
                                    </a>
                                )}
                            </div>
                        </div>
                    </motion.div>
                </div>
            </div>
            <style jsx>{`
                .release-section {
                    position: relative;
                    overflow: hidden;
                    padding-top: calc(var(--section-padding) + 40px);
                    border-bottom: 2px solid var(--color-volt-dark);
                }

                /* Volt corner ticks frame the section (poster crop marks) */
                .release-section::before,
                .release-section::after {
                    content: '';
                    position: absolute;
                    width: 26px;
                    height: 26px;
                    z-index: 3;
                    pointer-events: none;
                }
                .release-section::before {
                    top: 16px;
                    left: 16px;
                    border-top: 3px solid var(--color-volt);
                    border-left: 3px solid var(--color-volt);
                }

                .release-section::after {
                    bottom: 16px;
                    right: 16px;
                    border-bottom: 3px solid var(--color-volt);
                    border-right: 3px solid var(--color-volt);
                }

                .release-bg-section {
                    position: absolute;
                    inset: -60px;
                    background-image: url('/images/latestdrop section.webp');
                    background-size: cover;
                    background-position: center;
                    filter: blur(4px) saturate(1.1) brightness(0.75);
                    opacity: 1;
                    pointer-events: none;
                    z-index: 0;
                }

                .release-bg-blur {
                    position: absolute;
                    inset: -60px;
                    background-size: cover;
                    background-position: center;
                    filter: blur(100px) saturate(2);
                    opacity: 0.28;
                    pointer-events: none;
                    z-index: 1;
                }

                .release-bg-overlay {
                    position: absolute;
                    inset: 0;
                    background:
                        linear-gradient(180deg,
                            rgba(10,10,11,0.5) 0%,
                            rgba(10,10,11,0.25) 30%,
                            rgba(10,10,11,0.25) 70%,
                            rgba(10,10,11,0.6) 100%
                        );
                    z-index: 2;
                    pointer-events: none;
                }

                .release-grid {
                    display: grid;
                    grid-template-columns: clamp(280px, 40%, 420px) 1fr;
                    gap: clamp(40px, 8vw, 80px);
                    align-items: center;
                }

                /* Street Press: hairline between the grid columns on wide screens */
                @media (min-width: 901px) {
                    .info-container {
                        border-left: 1px solid var(--color-border-subtle);
                        padding-left: clamp(24px, 4vw, 56px);
                    }
                }

                @media (max-width: 900px) {
                    .release-grid {
                        grid-template-columns: 1fr;
                    }

                    .cover-wrapper {
                        max-width: 420px;
                        margin: 0 auto;
                    }
                }

                .cover-container {
                    perspective: 1000px;
                }

                /* Volt corner tick on the cover frame */
                .cover-wrapper::after {
                    content: '';
                    position: absolute;
                    top: 0;
                    left: 0;
                    width: 22px;
                    height: 22px;
                    border-top: 3px solid var(--color-volt);
                    border-left: 3px solid var(--color-volt);
                    z-index: 2;
                    pointer-events: none;
                }

                .cover-wrapper {
                    position: relative;
                    aspect-ratio: 1/1;
                    border-radius: var(--radius-md);
                    overflow: hidden;
                    border: 2px solid rgba(242, 239, 231, 0.35);
                    box-shadow: 6px 6px 0 rgba(201, 247, 58, 0.55);
                    transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.4s ease;
                }

                .cover-wrapper.is-playing {
                    transform: scale(1.02);
                    border-color: var(--color-volt);
                    box-shadow: 8px 8px 0 rgba(201, 247, 58, 0.7);
                }

                .cover-shimmer {
                    position: absolute;
                    inset: 0;
                    background: linear-gradient(135deg, rgba(242, 239, 231, 0.1) 0%, transparent 50%, rgba(242, 239, 231, 0.05) 100%);
                    mix-blend-mode: overlay;
                    pointer-events: none;
                }

                .visualizer-overlay {
                    position: absolute;
                    bottom: 24px;
                    right: 24px;
                    display: flex;
                    gap: 6px;
                    align-items: flex-end;
                    height: 48px;
                    padding: 8px;
                    background: rgba(10, 10, 11, 0.55);
                    border-radius: var(--radius-sm);
                    border: 1px solid rgba(242, 239, 231, 0.14);
                }

                .visualizer-bar {
                    width: 5px;
                    height: 100%;
                    background: var(--color-volt);
                    transform-origin: bottom;
                    animation: eqBounce 0.9s ease-in-out infinite;
                    border-radius: 1px;
                }

                .info-container {
                    padding: 20px 0;
                }

                /* Volt status sticker above the title */
                .release-status::before {
                    content: '●';
                    font-size: 0.6em;
                    margin-right: 10px;
                    vertical-align: 2px;
                }

                .release-status {
                    font-family: var(--font-condensed);
                    font-size: 0.85rem;
                    font-weight: 700;
                    letter-spacing: 0.2em;
                    text-transform: uppercase;
                    color: var(--color-volt);
                    margin-bottom: 12px;
                }

                .release-title {
                    font-size: clamp(3rem, 7vw, 5.5rem);
                    margin-bottom: 24px;
                    line-height: 0.95;
                    font-weight: 900;
                    text-shadow: 4px 4px 0 rgba(201, 247, 58, 0.75);
                }

                .release-description {
                    color: rgba(242, 239, 231, 0.62);
                    font-size: 1.1rem;
                    line-height: 1.7;
                    max-width: 540px;
                    margin-bottom: 40px;
                }

                .player-container {
                    margin-bottom: 40px;
                    max-width: 500px;
                }

                .player-container::before {
                    content: '';
                    display: block;
                    width: 56px;
                    height: 4px;
                    background: var(--color-volt);
                    transform: skewX(-20deg);
                    margin-bottom: 18px;
                }

                .player-label {
                    font-family: var(--font-condensed);
                    font-size: 0.75rem;
                    letter-spacing: 0.15em;
                    text-transform: uppercase;
                    color: var(--color-text-secondary);
                    margin-bottom: 16px;
                }

                .audio-wrapper {
                    background: rgba(242, 239, 231, 0.05);
                    border: 1px solid rgba(242, 239, 231, 0.14);
                    border-radius: var(--radius-md);
                    padding: 12px;
                    box-shadow: 0 10px 40px rgba(0,0,0,0.4);
                    transition: border-color 0.3s ease;
                }

                .audio-wrapper:hover {
                    border-color: rgba(201, 247, 58, 0.5);
                }

                .custom-audio {
                    width: 100%;
                    height: 40px;
                    filter: invert(1) hue-rotate(180deg) brightness(1.5);
                }

                .custom-audio:focus-visible {
                    outline: 2px solid var(--color-volt);
                    outline-offset: 2px;
                    border-radius: 4px;
                }

                .links-container {
                    max-width: 600px;
                }

                .links-label {
                    font-family: var(--font-condensed);
                    font-size: 0.75rem;
                    letter-spacing: 0.15em;
                    text-transform: uppercase;
                    color: var(--color-text-secondary);
                    margin-bottom: 16px;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }

                .links-label::after {
                    content: '';
                    flex: 1;
                    height: 1px;
                    background: var(--color-border-subtle);
                }

                .links-grid {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 12px;
                }

                .link-btn {
                    padding: 12px 24px;
                    font-size: 0.9rem;
                    background: rgba(242, 239, 231, 0.05);
                    border-color: rgba(242, 239, 231, 0.14);
                    transition: all 0.25s ease;
                }

                .link-btn:hover {
                    background: var(--color-volt);
                    color: #0A0A0B;
                    border-color: var(--color-volt);
                    transform: translate(-2px, -2px);
                    box-shadow: var(--shadow-hard-sm);
                }

                .link-btn:focus-visible {
                    outline: 2px solid var(--color-volt);
                    outline-offset: 2px;
                }
            `}</style>
        </section>
    );
}
function SpotifyIcon() {    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" style={{ marginRight: '8px' }}>
            <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
        </svg>
    );
}
function AppleIcon() {    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" style={{ marginRight: '8px' }}>
            <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
        </svg>
    );
}
