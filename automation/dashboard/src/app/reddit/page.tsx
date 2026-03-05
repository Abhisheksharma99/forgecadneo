"use client";

import { useState, useMemo } from "react";
import { formatDistanceToNow, format } from "date-fns";
import {
  Radio,
  Search,
  ExternalLink,
  MessageSquare,
  ArrowUpDown,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { useRedditMatches } from "@/hooks/use-data";

type SortField = "score" | "num_comments" | "created_utc" | "hours_old";
type SortDirection = "asc" | "desc";

export default function RedditPage() {
  const [subredditFilter, setSubredditFilter] = useState<string>("all");
  const [keywordFilter, setKeywordFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<SortField>("created_utc");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");

  const { data: matches, isLoading } = useRedditMatches();

  // Derive unique subreddits and keywords from data
  const subreddits = useMemo(() => {
    if (!matches) return [];
    const set = new Set(matches.map((m) => m.subreddit));
    return Array.from(set).sort();
  }, [matches]);

  const keywords = useMemo(() => {
    if (!matches) return [];
    const set = new Set(matches.map((m) => m.matched_keyword));
    return Array.from(set).sort();
  }, [matches]);

  // Filter and sort
  const filtered = useMemo(() => {
    if (!matches) return [];
    let result = [...matches];

    if (subredditFilter !== "all") {
      result = result.filter((m) => m.subreddit === subredditFilter);
    }
    if (keywordFilter !== "all") {
      result = result.filter((m) => m.matched_keyword === keywordFilter);
    }

    result.sort((a, b) => {
      const aVal = a[sortField];
      const bVal = b[sortField];
      if (sortDir === "asc") return (aVal as number) - (bVal as number);
      return (bVal as number) - (aVal as number);
    });

    return result;
  }, [matches, subredditFilter, keywordFilter, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div>
        <h1
          className="text-3xl font-bold text-[var(--color-forge-text-primary)]"
          style={{ fontFamily: "var(--font-heading)" }}
        >
          Reddit Monitor
        </h1>
        <p className="mt-1 text-sm text-[var(--color-forge-text-muted)]">
          Keyword-matched posts from engineering subreddits
        </p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          title="Total Matches"
          value={matches?.length ?? 0}
          subtitle="posts found"
          icon={Radio}
          color="accent"
          loading={isLoading}
        />
        <KpiCard
          title="Unique Subreddits"
          value={subreddits.length}
          subtitle="subreddits"
          icon={Search}
          color="secondary"
          loading={isLoading}
        />
        <KpiCard
          title="Unique Keywords"
          value={keywords.length}
          subtitle="keywords matched"
          icon={MessageSquare}
          color="info"
          loading={isLoading}
        />
      </div>

      {/* Filters */}
      <Card className="border-[var(--color-forge-border-default)] bg-[var(--color-forge-bg-card)]">
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm text-[var(--color-forge-text-muted)]">
                Subreddit:
              </span>
              <Select
                value={subredditFilter}
                onValueChange={setSubredditFilter}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All subreddits" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All subreddits</SelectItem>
                  {subreddits.map((sub) => (
                    <SelectItem key={sub} value={sub}>
                      r/{sub}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-[var(--color-forge-text-muted)]">
                Keyword:
              </span>
              <Select value={keywordFilter} onValueChange={setKeywordFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All keywords" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All keywords</SelectItem>
                  {keywords.map((kw) => (
                    <SelectItem key={kw} value={kw}>
                      {kw}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <span className="text-xs text-[var(--color-forge-text-muted)]">
              {filtered.length} result{filtered.length !== 1 ? "s" : ""}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Data Table */}
      <Card className="border-[var(--color-forge-border-default)] bg-[var(--color-forge-bg-card)]">
        <CardHeader>
          <CardTitle className="text-[var(--color-forge-text-primary)]">
            Matched Posts
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-[var(--color-forge-border-default)]">
                    <TableHead className="text-[var(--color-forge-text-muted)]">
                      Title
                    </TableHead>
                    <TableHead className="text-[var(--color-forge-text-muted)]">
                      Subreddit
                    </TableHead>
                    <TableHead className="text-[var(--color-forge-text-muted)]">
                      Keyword
                    </TableHead>
                    <TableHead className="text-[var(--color-forge-text-muted)]">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleSort("score")}
                        className="h-auto p-0 text-[var(--color-forge-text-muted)] hover:text-[var(--color-forge-text-primary)]"
                      >
                        Score
                        <ArrowUpDown className="ml-1 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-[var(--color-forge-text-muted)]">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleSort("num_comments")}
                        className="h-auto p-0 text-[var(--color-forge-text-muted)] hover:text-[var(--color-forge-text-primary)]"
                      >
                        Comments
                        <ArrowUpDown className="ml-1 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-[var(--color-forge-text-muted)]">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleSort("hours_old")}
                        className="h-auto p-0 text-[var(--color-forge-text-muted)] hover:text-[var(--color-forge-text-primary)]"
                      >
                        Age
                        <ArrowUpDown className="ml-1 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-[var(--color-forge-text-muted)]">
                      Found
                    </TableHead>
                    <TableHead className="text-[var(--color-forge-text-muted)] w-[60px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((match) => (
                    <TableRow
                      key={match.id}
                      className="border-[var(--color-forge-border-default)] hover:bg-[var(--color-forge-bg-elevated)]"
                    >
                      <TableCell className="max-w-[300px]">
                        <p className="truncate text-sm font-medium text-[var(--color-forge-text-primary)]">
                          {match.title}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-[var(--color-forge-text-muted)]">
                          by u/{match.author}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="secondary"
                          className="bg-[rgba(129,140,248,0.15)] text-[var(--color-forge-secondary)]"
                        >
                          r/{match.subreddit}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className="border-[var(--color-forge-border-default)] text-[var(--color-forge-text-muted)]"
                        >
                          {match.matched_keyword}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-[var(--color-forge-text-primary)]">
                        {match.score}
                      </TableCell>
                      <TableCell className="text-sm text-[var(--color-forge-text-primary)]">
                        {match.num_comments}
                      </TableCell>
                      <TableCell className="text-sm text-[var(--color-forge-text-muted)]">
                        {match.hours_old.toFixed(1)}h
                      </TableCell>
                      <TableCell className="text-xs text-[var(--color-forge-text-muted)]">
                        {formatDistanceToNow(new Date(match.found_at), {
                          addSuffix: true,
                        })}
                      </TableCell>
                      <TableCell>
                        <a
                          href={match.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center rounded-md p-2 text-[var(--color-forge-text-muted)] transition-colors hover:bg-[var(--color-forge-bg-elevated)] hover:text-[var(--color-forge-accent)]"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filtered.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={8}
                        className="py-8 text-center text-sm text-[var(--color-forge-text-muted)]"
                      >
                        No matches found for the selected filters.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
