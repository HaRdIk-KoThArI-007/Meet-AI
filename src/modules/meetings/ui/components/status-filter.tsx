import {
    CircleXIcon,
    CircleCheckIcon,
    ClockArrowUpIcon,
    VideoIcon,
    LoaderIcon,
  } from "lucide-react";
  
  import { CommandSelect } from "@/components/command-select";
  import { MeetingStatus } from "../../types";
  import { useMeetingsFilters } from "../../server/hooks/use-meetings-filters";
  
  const options = [
    {
      id: MeetingStatus.Upcoming,
      value: MeetingStatus.Upcoming,
      label: MeetingStatus.Upcoming,
      children: (
        <div className="flex items-center gap-x-2 capitalize">
          <ClockArrowUpIcon />
          {MeetingStatus.Upcoming}
        </div>
      ),
    },
    {
      id: MeetingStatus.Completed,
      value: MeetingStatus.Completed,
      label: MeetingStatus.Completed,
      children: (
        <div className="flex items-center gap-x-2 capitalize">
          <CircleCheckIcon />
          {MeetingStatus.Completed}
        </div>
      ),
    },
    {
      id: MeetingStatus.Active,
      value: MeetingStatus.Active,
      label: MeetingStatus.Active,
      children: (
        <div className="flex items-center gap-x-2 capitalize">
          <VideoIcon />
          {MeetingStatus.Active}
        </div>
      ),
    },
    {
      id: MeetingStatus.Processing,
      value: MeetingStatus.Processing,
      label: MeetingStatus.Processing,
      children: (
        <div className="flex items-center gap-x-2 capitalize">
          <LoaderIcon />
          {MeetingStatus.Processing}
        </div>
      ),
    },
    {
      id: MeetingStatus.Cancelled,
      value: MeetingStatus.Cancelled,
      label: MeetingStatus.Cancelled,
      children: (
        <div className="flex items-center gap-x-2 capitalize">
          <CircleXIcon />
          {MeetingStatus.Cancelled}
        </div>
      ),
    },
  ];
  
  export const StatusFilter = () => {
    const [filters, setFilters] = useMeetingsFilters();
  
    return (
      <CommandSelect
        placeholder="Filter by Status"
        className="h-9"
        options={options}
        onSearch={() => {}}
        onSelect={(value) => setFilters({ status: value as MeetingStatus })}
        value={filters.status ?? ""}
      />
    );
  };
  
  
  
