import {ResponsiveDialog} from "@/components/responsive-dialog";
import { useRouter } from "next/navigation";
import { MeetingForm } from "./meeting-form";
interface NewMeetingDialogProps {
    open: boolean;
    openChange: (open: boolean) => void;
};
export const NewMeetingDialog = ({open, openChange}: NewMeetingDialogProps) => {
    const router = useRouter();
    return(
        <ResponsiveDialog 
        title="New Meeting"
        description="Create a new Meeting "
        open={open}
        onOpenChange={openChange}
        >
           <MeetingForm
           onSuccess={(id) =>{ 
            openChange(false)
            router.push(`/meetings/${id}`)
           }}
           onCancel={() => openChange(false)}
           />
        </ResponsiveDialog>
    );
};