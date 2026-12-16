'use client';

import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { LogOut, User } from 'lucide-react';

export function UserHeader() {
  const { username, signOut } = useAuth();

  if (!username) return null;

  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-2 text-gray-700">
        <User className="h-4 w-4" />
        <span className="font-medium">{username}</span>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={() => signOut()}
        className="gap-2"
      >
        <LogOut className="h-4 w-4" />
        Log out
      </Button>
    </div>
  );
}
