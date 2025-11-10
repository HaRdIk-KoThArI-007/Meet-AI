import {ResponsiveDialog} from "@/components/responsive-dialog";
import { MeetingForm } from "./meeting-form";
import { MeetingGetOne } from "../../types";
interface UpdateMeetingDialogProps {
    open: boolean;
    openChange: (open: boolean) => void;
    initialValues: MeetingGetOne;
};
export const UpdateMeetingDialog = ({open, openChange , initialValues}: UpdateMeetingDialogProps) => {
    return(
        <ResponsiveDialog 
        title="Edit Meeting"
        description="Edit the Meeting detaills "
        open={open}
        onOpenChange={openChange}
        >
           <MeetingForm
           onSuccess={() =>{ 
            openChange(false)
           }}
           onCancel={() => openChange(false)}
           initialValues={initialValues}
           />
        </ResponsiveDialog>
    );
};