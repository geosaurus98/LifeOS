"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { HabitEditor } from "@/components/habits/HabitEditor";
import { HabitList } from "@/components/habits/HabitList";
import { Button, PageHeader } from "@/components/ui";
import { useToday } from "@/hooks/useData";

export default function ResolutionsPage() {
  const today = useToday();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader
        title="Resolutions"
        subtitle="Yearly habits. Weeks start on Monday; pause a habit when you travel so it doesn't break your streak."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden /> New resolution
          </Button>
        }
      />
      <HabitList today={today} variant="page" />
      <HabitEditor open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
