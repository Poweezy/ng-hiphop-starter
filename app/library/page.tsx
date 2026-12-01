import { prisma } from '@/app/db';
import type { Song } from '@prisma/client';
import type { Metadata } from 'next';
import MusicLibrary from '@/components/MusicLibrary';
import SectionHero from '@/components/SectionHero';

// Revalidate every 60 seconds
export const revalidate = 60;

export const metadata: Metadata = {
    title: 'Music Library',
    description: 'Stream all Nerd Gauge releases, from the classics to the latest drops. Explore the full discography of authentic Eswatini rap, hip-hop, and urban culture.',
    alternates: {
        canonical: '/library',
    },
    openGraph: {
        title: 'Music Library — Nerd Gauge',
        description: 'Stream all releases, from the classics to the latest drops.',
        url: 'https://ng-hiphop.com/library',
        siteName: 'Nerd Gauge',
        images: [
            {
                url: '/og-image.jpg',
                width: 1200,
                height: 630,
                alt: 'Nerd Gauge Music Library',
            },
        ],
        locale: 'en_US',
        type: 'website',
    },
};

export default async function LibraryPage() {
    let songs: Song[] = [];
    try {
        songs = await prisma.song.findMany({
            where: { is_active: true },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
    } catch {
        // Database unavailable during build or runtime — render empty library
    }

    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Nerd Gauge Music Library',
        description: 'Full discography of active Nerd Gauge releases',
        url: 'https://ng-hiphop.com/library',
        numberOfItems: songs.length,
        itemListElement: songs.map((song, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: song.title,
            url: `https://ng-hiphop.com/library#song-${song.id}`,
        })),
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            <SectionHero
                image="/images/section-heroes/vault.jpg"
                eyebrow="Nerd Gauge Library"
                title="The Vault"
                subtitle="Stream. Discover. Vibe."
                asPageHeading
                priority
                imagePosition="72% center"
            >
                <a href="#library-grid" className="btn btn-primary">Browse the Library</a>
            </SectionHero>
            <MusicLibrary songs={songs} />
        </>
    );
}
