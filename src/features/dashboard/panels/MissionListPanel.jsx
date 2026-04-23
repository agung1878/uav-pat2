import React, { useState, useEffect } from 'react';
import { missionService } from '../../../services/api';

const StatBox = ({ count, label }) => (
    <div className="flex flex-col items-center justify-center bg-[#1c222c] rounded-[12px] border border-[#2a3240] w-[186px] h-[62px] shadow-lg">
        <span className="text-white text-[18px] font-bold tracking-wider leading-none">{count}</span>
        <span className="text-gray-400 text-[11px] mt-1">{label}</span>
    </div>
);

export default function MissionListPanel() {
    const [missions, setMissions] = useState([]);
    const [stats, setStats] = useState({ total: 0, waiting: 0, completed: 0 });
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        const fetchMissions = async () => {
            try {
                const data = await missionService.getMissions(1, 50);
                if (data && data.items) {
                    setMissions(data.items);

                    const waiting = data.items.filter(m => {
                        const status = (m.status || '').toLowerCase();
                        return status === 'waiting' || status === 'pending';
                    }).length;
                    const completed = data.items.filter(m => (m.status || '').toLowerCase() === 'completed').length;

                    setStats({
                        total: data.total || data.items.length,
                        waiting: waiting,
                        completed: completed
                    });
                }
            } catch (error) {
                console.error("Error fetching missions:", error);
                setErrorMsg(error.message);
            } finally {
                setIsLoading(false);
            }
        };

        fetchMissions();
    }, []);

    const formatDate = (dateString) => {
        if (!dateString) return '';
        const d = new Date(dateString);
        if (Number.isNaN(d.getTime())) return dateString;
        const pad = (n) => String(n).padStart(2, '0');
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}\n${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    };

    return (
        <div className="w-full h-full flex flex-row gap-[16px] select-none">

            {/* Left Column - Stats */}
            <div className="w-[186px] shrink-0 flex flex-col justify-between h-full">
                <StatBox count={stats.total} label="Total Mission" />
                <StatBox count={stats.waiting} label="Waiting" />
                <StatBox count={stats.completed} label="Completed" />
            </div>

            {/* Right Column - Mission Table */}
            <div className="flex-1 overflow-hidden bg-[#1c222c] rounded-2xl border border-[#2a3240] shadow-lg flex flex-col p-4">

                {/* Table Header */}
                <div className="grid grid-cols-[1fr_2fr_2fr] text-[11px] font-semibold text-gray-400 border-b border-[#2a3240] pb-2 mb-2 uppercase tracking-wider">
                    <div>Date</div>
                    <div>Mission</div>
                    <div>Status</div>
                </div>

                {/* Table Body */}
                <div className="flex-1 overflow-y-auto pr-2 space-y-[2px] custom-scrollbar">
                    {isLoading ? (
                        <div className="text-gray-400 text-xs py-2 px-1">Loading missions...</div>
                    ) : errorMsg ? (
                        <div className="text-red-400 text-xs py-2 px-1 flex flex-col items-center justify-center h-full text-center">
                            <span>Oops, error loading missions:</span>
                            <span className="opacity-80 mt-1">{errorMsg}</span>
                        </div>
                    ) : missions.length === 0 ? (
                        <div className="text-gray-400 text-xs py-2 px-1 flex items-center justify-center h-full italic">No missions found.</div>
                    ) : (
                        missions.map((mission) => {
                            const statusText = mission.status || 'unknown';
                            const active = statusText.toLowerCase() === 'in_progress' || statusText.toLowerCase() === 'in progress';
                            return (
                                <div
                                    key={mission.id}
                                    className={`grid grid-cols-[1fr_2fr_2fr] items-center text-xs py-2 px-1 rounded transition-colors ${active ? 'bg-[#202834]' : 'hover:bg-[#202834]/50'}`}
                                >
                                    <div className="text-gray-300 leading-tight whitespace-pre-line text-[10px]">
                                        {formatDate(mission.schedule || mission.scheduled_at || mission.created_at)}
                                    </div>
                                    <div className={`font-medium ${active ? 'text-[#3b82f6] border-b border-[#3b82f6] w-max' : 'text-gray-200'} truncate mr-2`}>
                                        {mission.mission_name || mission.name || `Mission #${mission.id}`}
                                    </div>
                                    <div className="text-gray-300">
                                        {statusText}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>

            </div>

        </div>
    );
}
