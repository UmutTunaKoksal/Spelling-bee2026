'use client';

import Link from 'next/link';
import { WORDS } from '@/lib/words';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PlayCircle, History } from 'lucide-react';

export function WordSetSelector() {
  const { hasResumableProgress, getResumablePage } = useAuth();
  const canResume = hasResumableProgress();
  const resumePage = getResumablePage();

  return (
    <Card className="p-8 bg-white mb-8">
      <h2 className="text-2xl font-bold text-gray-800 mb-6 text-center">
        2027 School Qualification Words
      </h2>
      <div className="text-center mb-6">
        <p className="text-gray-600 mb-4">
          Complete all {WORDS.length} words to master the spelling bee challenge
        </p>
      </div>
      <div className="flex flex-col sm:flex-row justify-center gap-4">
        {canResume && (
          <Link href={`/page/${resumePage}`} className="block">
            <Button variant="outline" className="px-8 py-2 text-lg gap-2 w-full">
              <History className="h-5 w-5" />
              Resume at Page {resumePage}
            </Button>
          </Link>
        )}
        <Link href={canResume ? `/page/1` : '/page/1'} className="block">
          <Button className="bg-blue-600 hover:bg-blue-700 px-8 py-2 text-lg gap-2 w-full">
            <PlayCircle className="h-5 w-5" />
            {canResume ? 'Start Fresh' : 'Start Spelling Bee'}
          </Button>
        </Link>
      </div>
    </Card>
  );
}
