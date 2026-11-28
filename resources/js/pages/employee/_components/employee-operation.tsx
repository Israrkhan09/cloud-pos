
import { router, useForm } from "@inertiajs/react"
import { toast } from "sonner"
import { Mode } from "@/types"
import { useEffect, useState } from "react"
import { EmployeeFormProps } from "./employee"
import AppSheet from "@/components/app/app-sheet"
import EmployeeForm from "./employee-form"
import { useSheetStore } from "@/hooks/use-sheet"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import Icon from "@/components/ui/icon"
import { format } from "date-fns"

type EmployeeOperationProps = {
    employeeId: number | null,
    mode: Mode
}

export function EmployeeOperation({ employeeId, mode }: EmployeeOperationProps) {

    const drawerTitle = mode == 'add'
        ? 'Add Employee'
        : mode == 'edit'
            ? "Edit Employee"
            : 'Employee Details'

    const [isProcessing, setIsProcessing] = useState<boolean>(false)
    const [employee, setEmployee] = useState<any | null>(null)
    const { closeSheet } = useSheetStore()

    const {
        data,
        setData,
        post,
        processing,
        errors,
        reset,
    } = useForm<Required<EmployeeFormProps>>({
        name: "",
        phone: "",
        address: "",
        joined_at: null,
        department: "",
        position: "",
        document_type: "",
        document_number: "",
        avatar: null,
        document_files: [],
        status: "",
    })

    useEffect(() => {
        if (!employeeId) return
        setIsProcessing(true)
        const fetchEmployee = async () => {
            try {
                const result = await fetch(route('employees.show', employeeId))
                const response = await result.json()
                if (response) {
                    setEmployee(response)
                    setData({
                        name: response.name || "",
                        phone: response.phone || "",
                        address: response.address || "",
                        joined_at: response.joined_at || null,
                        department: response.department || "",
                        position: response.position || "",
                        document_type: response.document_type || "",
                        document_number: response.document_number || "",
                        avatar: response.avatar || null,
                        document_files: response.document_files || [],
                        status: response.status || "active",
                    })
                }
            } catch (err: any) {
                console.error("Failed to load employee details:", err);
            } finally {
                setIsProcessing(false)
            }

        }
        fetchEmployee()
    }, [employeeId])


    const handleSubmit = () => {
        if (mode == "add") {
            post(route('employees.store'), {
                onSuccess: () => {
                    toast.success('Employee created successfully')
                    closeSheet()
                    reset();
                }
            })
        }
        if (mode == "edit" && employeeId) {
            router.post(route('employees.update', employeeId), {
                _method: "put",
                ...data
            }, {
                onSuccess: () => {
                    toast.success('Employee updated successfully')
                    closeSheet()
                    reset();
                }
            })
        }
    }

    const formatSafeDate = (d: string | null | undefined) => {
        if (!d) return "-";
        try {
            const parsed = new Date(d);
            return isNaN(parsed.getTime()) ? String(d) : format(parsed, 'PPP');
        } catch {
            return String(d);
        }
    }

    return (
        <AppSheet
            title={drawerTitle}
            subTitle="Employee Record"
            onConfirm={mode === 'view' ? undefined : handleSubmit}
            processing={processing}
        >
            {(mode == 'add' || mode == 'edit') && (
                <EmployeeForm
                    data={data}
                    setData={setData}
                    errors={errors}
                    isProcessing={isProcessing}
                />
            )}
            {mode == 'view' && (
                <div className="grid gap-5 px-2 py-3 text-sm">
                    {isProcessing && (
                        <div className="flex items-center justify-center py-8 text-gray-500">
                            <Icon name="Spinner" className="h-5 w-5 animate-spin me-2" />
                            Loading employee record...
                        </div>
                    )}
                    {!isProcessing && employee && (
                        <div className="space-y-4">
                            <div className="flex items-center gap-4 bg-gray-50 p-3 rounded-lg border border-gray-100">
                                <Avatar className="size-16">
                                    <AvatarImage src={employee.avatar_url} alt={employee.name} />
                                    <AvatarFallback className="text-xl bg-emerald-100 text-emerald-800">
                                        <Icon name="User" />
                                    </AvatarFallback>
                                </Avatar>
                                <div className="space-y-1">
                                    <div className="text-base font-bold text-gray-900">{employee.name}</div>
                                    <div className="text-xs text-gray-500">{employee.code || `ID: #${employee.id}`}</div>
                                    <Badge variant={employee.status === 'active' ? 'success' : 'secondary'} className="capitalize text-xs">
                                        {employee.status || 'Active'}
                                    </Badge>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3 text-xs bg-white p-3 rounded-lg border border-gray-200">
                                <div>
                                    <span className="text-gray-500 block mb-0.5">Department</span>
                                    <span className="font-semibold text-gray-800 capitalize">{employee.department || '-'}</span>
                                </div>
                                <div>
                                    <span className="text-gray-500 block mb-0.5">Position</span>
                                    <span className="font-semibold text-gray-800 capitalize">{employee.position || '-'}</span>
                                </div>
                                <div>
                                    <span className="text-gray-500 block mb-0.5">Phone</span>
                                    <span className="font-semibold text-gray-800">{employee.phone || '-'}</span>
                                </div>
                                <div>
                                    <span className="text-gray-500 block mb-0.5">Joined At</span>
                                    <span className="font-semibold text-gray-800">{formatSafeDate(employee.joined_at)}</span>
                                </div>
                                <div className="col-span-2">
                                    <span className="text-gray-500 block mb-0.5">Address</span>
                                    <span className="font-semibold text-gray-800">{employee.address || '-'}</span>
                                </div>
                                {employee.document_type && (
                                    <div className="col-span-2 pt-2 border-t">
                                        <span className="text-gray-500 block mb-0.5">Document ({employee.document_type})</span>
                                        <span className="font-semibold text-gray-800">{employee.document_number || '-'}</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            )}

        </AppSheet>
    )
}