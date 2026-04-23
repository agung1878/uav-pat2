import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { missionService } from '../../../services/api';

export default function MissionListPanel({ onAddMission }) {
    const navigate = useNavigate();
    const [missions, setMissions] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        const fetchMissions = async () => {
            try {
                const data = await missionService.getMissions();
                setMissions(data?.items || []);
            } catch (error) {
                console.error('Error fetching missions:', error);
                setErrorMsg(error.message || 'Failed to load missions');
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

    const getScheduleLabel = (scheduleType) => {
        if (!scheduleType || scheduleType === 'none') return 'One-time';
        return scheduleType.charAt(0).toUpperCase() + scheduleType.slice(1);
    };

    const handleRowClick = (mission) => {
        const status = (mission.status || '').toLowerCase();
        if (status === 'in_progress' || status === 'in progress') {
            navigate('/missions/active');
        }
    };

    return (
        <div className="w-full h-full p-5 flex flex-col select-none">
            {/* Header */}
            <div className="flex justify-between items-center mb-4">
                <div className="flex items-center space-x-3">
                    <h2 className="text-white text-[18px] font-bold tracking-wide">Mission List</h2>
                    <span className="text-gray-400 text-[11px] font-semibold mt-1">{missions.length} Mission</span>
                </div>
                <button
                    onClick={onAddMission}
                    className="bg-gradient-to-b from-[#ea580c] to-[#9c3804] border border-[#ea580c] rounded px-4 py-1.5 text-white text-xs font-bold shadow-lg hover:brightness-110 transition flex items-center space-x-1"
                >
                    <span className="text-lg leading-none mb-[2px]">+</span>
                    <span>Add Mission</span>
                </button>
            </div>

            {/* Table Header */}
            <div className="grid grid-cols-[1fr_2fr_1.5fr_1fr] text-[10px] font-semibold text-gray-400 border-b border-[#2a3240] pb-2 mb-2 uppercase tracking-wider">
                <div>Date</div>
                <div>Mission</div>
                <div>Action</div>
                <div>Status</div>
            </div>

            {/* Table Body */}
            <div className="flex-1 overflow-y-auto pr-1 space-y-1 custom-scrollbar">
                {isLoading ? (
                    <div className="text-gray-400 text-xs py-2 px-1">Loading missions...</div>
                ) : errorMsg ? (
                    <div className="text-red-400 text-xs py-2 px-1">{errorMsg}</div>
                ) : missions.length === 0 ? (
                    <div className="text-gray-400 text-xs py-2 px-1 italic">No missions found.</div>
                ) : (
                    missions.map((mission) => {
                        const status = mission.status || 'unknown';
                        const isActive = status.toLowerCase() === 'in_progress' || status.toLowerCase() === 'in progress';
                        return (
                            <div
                                key={mission.id}
                                className={`grid grid-cols-[1fr_2fr_1.5fr_1fr] items-center text-xs py-2 px-1 rounded transition-colors ${isActive ? 'bg-[#202834]' : 'hover:bg-[#202834]/50'} ${isActive ? 'cursor-pointer' : ''}`}
                                onClick={() => handleRowClick(mission)}
                            >
                                <div className="text-gray-300 leading-tight whitespace-pre-line text-[10px]">
                                    {formatDate(mission.scheduled_at)}
                                </div>
                                <div className={`text-[11px] font-medium ${isActive ? 'text-[#3b82f6]' : 'text-gray-200'} truncate mr-2`}>
                                    {mission.name || `Mission #${mission.id}`}
                                </div>
                                <div className="text-gray-300 text-[11px]">
                                    {getScheduleLabel(mission.schedule_type)}
                                </div>
                                <div className="text-gray-300 text-[11px] capitalize">
                                    {status.replace('_', ' ')}
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
}
