"use client";
import { SidebarProvider } from "@/components/ui/sidebar";
import { DashboardSidebar } from "@/modules/dashboard/ui/components/dashboard-sidebar";
import React from "react";

interface Props {
    children: React.ReactNode;
}

const Layout = ({ children }: Props) => {
    return (
        <SidebarProvider>
            <div className="flex h-screen w-screen">
                <DashboardSidebar />
                <main className="flex-1 flex flex-col bg-muted overflow-auto">
                    {children}
                </main>
            </div>
        </SidebarProvider>
    );
};

export default Layout;