import {ResponsiveDialog} from "@/components/responsive-dialog";
import { AgentForm } from "./agent-form";
import { AgentGetOne } from "../../types";
interface UpdateAgentDialogProps {
    open: boolean;
    openChange: (open: boolean) => void;
    initialValues: AgentGetOne;
};
export const UpdateAgentDialog = ({open, openChange,initialValues}: UpdateAgentDialogProps) => {
    return(
        <ResponsiveDialog 
        title="Edit Agent"
        description="Edit the agent details "
        open={open}
        onOpenChange={openChange}
        >
            <AgentForm
            onSuccess={() => openChange(false)}
            onCancel={() => openChange(false)}
            initialValues={initialValues}
            
            
            />
        </ResponsiveDialog>
    );
};