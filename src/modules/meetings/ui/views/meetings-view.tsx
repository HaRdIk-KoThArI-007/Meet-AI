"use client";
import { useTRPC } from "@/trpc/client";
import { LoadingState } from "@/components/loading-state";
import { ErrorState } from "@/components/error-state";
import { useSuspenseQuery } from "@tanstack/react-query";
import { DataTable } from "@/components/data-table";
import { columns } from "../components/columns";
import { EmptyState } from "@/components/empty-state";
import { useMeetingsFilters } from "../../server/hooks/use-meetings-filters";
import { DataPagination } from "@/modules/agents/ui/components/data-pagination";
import { useRouter } from "next/navigation";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";


export const MeetingsView = () => {
    const [filters, setFilters] = useMeetingsFilters();
    const trpc = useTRPC();
    const router = useRouter();
    const { data } = useSuspenseQuery(
        trpc.meetings.getMany.queryOptions({
            ...filters,
        })
    );
    return (
        <div className="flex-1 pb-4 px-4 md:px-8 flex flex-col gap-y-4">
            <DataTable 
            data={data.items} 
            columns={columns}
            onRowClick={(row) => router.push(`/meetings/${row.id}`)}
            />
            <DataPagination
                page={filters.page}
                totalPages={data.totalPages}
                onPageChange={(page) => setFilters({ page })}
            />
            {data.items.length === 0 && (
                <EmptyState
                    title="Create your first Meeting"
                    description="Create a meeting to get started."
                />
            )}
        </div>
    );
};
export const MeetingsViewLoading = () => {
    return (
        <LoadingState
            title="Loading Meetings"
            description="This may take a few seconds"
        />
    );
};
export const MeetingsViewError = () => {
    return (
        <ErrorState
            title="Error loading Meetings"
            description="Something went wrong"
        />
    )
}


